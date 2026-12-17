import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBalanceUpdated } from '../src/balance-updated.js';
import { startConsumer } from '../src/consumer.js';

const from = 'a3e7c906-708a-463b-a970-a35defb91595';
const to = 'a3e7c906-708a-463b-a970-a35defb91596';
const event = {
  Name: 'BalanceUpdated',
  Payload: {
    account_id_from: from,
    account_id_to: to,
    balance_account_id_from: 98.75,
    balance_account_id_to: 51.25,
  },
};
const encode = (event) => Buffer.from(JSON.stringify(event));
const accounts = [{ accountId: from, balance: 98.75 }, { accountId: to, balance: 51.25 }];

test('validates the WalletCore envelope, UUIDs and numeric balances', () => {
  assert.deepEqual(parseBalanceUpdated(encode(event)), accounts);
  for (const value of [
    null, Buffer.from('{'), encode({ ...event, Name: 'TransactionCreated' }),
    encode({ ...event, Payload: null }),
    encode({ ...event, Payload: { ...event.Payload, account_id_from: 'wrong' } }),
    encode({ ...event, Payload: { ...event.Payload, balance_account_id_to: '51.25' } }),
    Buffer.from(JSON.stringify(event).replace('51.25', '1e400')),
  ]) {
    assert.equal(parseBalanceUpdated(value), null);
  }
});

async function harness({ apply, commit, retryDelay } = {}) {
  const operations = [];
  const controller = new AbortController();
  let handleBatch;
  await startConsumer({
    signal: controller.signal,
    retryDelay,
    consumer: {
      async connect() {},
      async subscribe(options) {
        assert.deepEqual(options, { topic: 'balances', fromBeginning: true });
      },
      async run(options) {
        assert.equal(options.autoCommit, false);
        assert.equal(options.eachBatchAutoResolve, false);
        assert.equal(options.partitionsConsumedConcurrently, 1);
        handleBatch = options.eachBatch;
      },
      async commitOffsets(offsets) {
        operations.push(['commit', ...offsets]);
        await commit?.();
      },
    },
    repository: {
      async apply(position, accounts) {
        operations.push(['apply', position, accounts]);
        await apply?.(position, controller);
      },
    },
    logger: {
      warn(position) { operations.push(['warn', position]); },
      error(position) { operations.push(['error', position.offset]); },
    },
  });

  return {
    operations,
    deliver: (...messages) => handleBatch({
      batch: { topic: 'balances', partition: 0, messages },
      async heartbeat() {},
      isRunning: () => true,
      isStale: () => false,
      resolveOffset: (offset) => operations.push(['resolve', offset]),
    }),
  };
}

const position = (offset) => ({ topic: 'balances', partition: 0, offset });
const message = (offset, value = encode(event)) => ({ offset, value });

test('each record is persisted, committed and resolved before processing the next', async () => {
  const first = '9007199254740993';
  const second = '9007199254740994';
  const { operations, deliver } = await harness();
  await deliver(message(first), message(second));
  assert.deepEqual(operations, [
    ['apply', position(first), accounts], ['commit', position(second)], ['resolve', first],
    ['apply', position(second), accounts], ['commit', position('9007199254740995')], ['resolve', second],
  ]);
});

test('retries only the failed record and stops on shutdown without committing or resolving it', async () => {
  let attempts = 0;
  const { operations, deliver } = await harness({
    retryDelay: async () => {},
    apply: async ({ offset }, controller) => {
      if (offset === '1') return;
      if (++attempts === 2) controller.abort();
      throw new Error('database unavailable');
    },
  });
  await deliver(message('1'), message('2'), message('3'));
  assert.deepEqual(operations, [
    ['apply', position('1'), accounts], ['commit', position('2')], ['resolve', '1'],
    ['apply', position('2'), accounts], ['error', '2'],
    ['apply', position('2'), accounts], ['error', '2'],
  ]);
});

test('commit failure leaves the record unresolved and blocks the rest of the batch', async () => {
  const { operations, deliver } = await harness({ commit: async () => { throw new Error('commit failed'); } });
  await assert.rejects(deliver(message('1'), message('2')), /commit failed/);
  assert.deepEqual(operations, [['apply', position('1'), accounts], ['commit', position('2')]]);
});

test('invalid events are logged, committed and resolved without touching the database', async () => {
  const { operations, deliver } = await harness();
  await deliver(message('1', null));
  assert.deepEqual(operations, [['warn', position('1')], ['commit', position('2')], ['resolve', '1']]);
});
