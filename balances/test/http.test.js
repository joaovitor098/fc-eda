import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHttpServer } from '../src/http.js';

test('GET /balances/:account_id validates UUIDs and returns known balances as numbers', async (t) => {
  const id = 'a3e7c906-708a-463b-a970-a35defb91595';
  const row = { account_id: id, balance: 0 };
  const queries = [];
  const app = createHttpServer({
    async find(id) {
      queries.push(id);
      return id === row.account_id ? row : undefined;
    },
  });
  t.after(() => app.close());

  const known = await app.inject('/balances/' + id.toUpperCase());
  assert.equal(known.statusCode, 200);
  assert.deepEqual(known.json(), row);
  assert.equal((await app.inject('/balances/invalid')).statusCode, 400);
  assert.equal((await app.inject('/balances')).statusCode, 400);

  const unknown = 'a3e7c906-708a-463b-a970-a35defb91596';
  assert.equal((await app.inject('/balances/' + unknown)).statusCode, 404);
  assert.deepEqual(queries, [id, unknown]);
});
