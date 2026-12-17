import { createPool } from 'mysql2/promise';
import { createUnitOfWork } from './unit-of-work.js';

export function createBalancePool(env) {
  return createPool({
    host: env.MYSQL_HOST,
    port: Number(env.MYSQL_PORT ?? 3306),
    database: env.MYSQL_DATABASE,
    user: env.MYSQL_USER,
    password: env.MYSQL_PASSWORD,
    supportBigNumbers: true,
    bigNumberStrings: true,
  });
}

export function createBalanceRepository(pool) {
  const unitOfWork = createUnitOfWork(pool);

  return {
    async find(accountId) {
      const [rows] = await pool.execute(
        'SELECT account_id, balance FROM balances WHERE account_id = ?',
        [accountId],
      );
      return rows[0];
    },

    async apply({ topic, partition, offset }, accounts) {
      return unitOfWork.run(async ({ execute }) => {
        // Acquire the partition row even on the first delivery.
        await execute(
          `INSERT INTO kafka_offsets (topic, partition_id, last_offset) VALUES (?, ?, -1)
           ON DUPLICATE KEY UPDATE last_offset = last_offset`,
          [topic, partition],
        );
        const [[previous]] = await execute(
          'SELECT last_offset FROM kafka_offsets WHERE topic = ? AND partition_id = ? FOR UPDATE',
          [topic, partition],
        );
        if (BigInt(offset) > BigInt(previous.last_offset)) {
          for (const { accountId, balance } of accounts) {
            await execute(
              'INSERT INTO balances (account_id, balance) VALUES (?, ?) ON DUPLICATE KEY UPDATE balance = ?',
              [accountId, balance, balance],
            );
          }
          await execute(
            'UPDATE kafka_offsets SET last_offset = ? WHERE topic = ? AND partition_id = ?',
            [offset, topic, partition],
          );
        }
      });
    },
  };
}
