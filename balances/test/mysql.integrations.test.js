import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBalancePool, createBalanceRepository } from '../src/repository.js';

test('MySQL upserts atomically, preserves precise offsets and rolls back partial updates', async (t) => {
  const pool = createBalancePool(process.env);
  const connection = await pool.getConnection().catch(async (error) => {
    await pool.end();
    throw error;
  });
  t.after(async () => {
    connection.destroy();
    await pool.end();
  });

  await connection.query("SET SESSION sql_mode = 'STRICT_TRANS_TABLES'");

  // Temporary copies shadow the migrated tables only for this connection.
  await connection.query('CREATE TEMPORARY TABLE temp_balances LIKE balances');
  await connection.query('CREATE TEMPORARY TABLE temp_offsets LIKE kafka_offsets');
  await connection.query('CREATE TEMPORARY TABLE balances LIKE temp_balances');
  await connection.query('CREATE TEMPORARY TABLE kafka_offsets LIKE temp_offsets');
  const repository = createBalanceRepository({
    execute: connection.execute.bind(connection),
    async getConnection() {
      return {
        beginTransaction: connection.beginTransaction.bind(connection),
        execute: connection.execute.bind(connection),
        commit: connection.commit.bind(connection),
        rollback: connection.rollback.bind(connection),
        destroy: connection.destroy.bind(connection),
        release() {},
      };
    },
  });

  const from = 'a3e7c906-708a-463b-a970-a35defb91595';
  const to = 'a3e7c906-708a-463b-a970-a35defb91596';
  const at = (offset) => ({ topic: 'balances', partition: 0, offset });
  const entries = (first, second) => [
    { accountId: from, balance: first }, { accountId: to, balance: second },
  ];
  const offset1 = '9007199254740992';
  const offset2 = '9007199254740993';
  const offset3 = '9007199254740994';

  await repository.apply(at(offset1), entries(100, 50));
  assert.deepEqual(await repository.find(from), { account_id: from, balance: 100 });
  await repository.apply(at(offset2), entries(98.75, 51.25));
  await repository.apply(at(offset2), entries(100, 50));
  await repository.apply(at(offset1), entries(100, 50));

  await assert.rejects(repository.apply(at(offset3), entries(97, null)), { code: 'ER_BAD_NULL_ERROR' });
  assert.deepEqual(await repository.find(from), { account_id: from, balance: 98.75 });
  assert.deepEqual(await repository.find(to), { account_id: to, balance: 51.25 });
  const [[checkpoint]] = await connection.execute('SELECT last_offset FROM kafka_offsets');
  assert.equal(checkpoint.last_offset, offset2);

  await repository.apply(at(offset3), [
    { accountId: from, balance: 97 }, { accountId: from, balance: 96.5 },
  ]);
  assert.deepEqual(await repository.find(from), { account_id: from, balance: 96.5 });
  const [[recovered]] = await connection.execute('SELECT last_offset FROM kafka_offsets');
  assert.equal(recovered.last_offset, offset3);
});
