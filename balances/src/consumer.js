import { setTimeout as delay } from 'node:timers/promises';
import { parseBalanceUpdated } from './balance-updated.js';

export async function startConsumer({ consumer, repository, logger, signal, retryDelay = delay }) {
  await consumer.connect();
  await consumer.subscribe({ topic: 'balances', fromBeginning: true });
  await consumer.run({
    autoCommit: false,
    eachBatchAutoResolve: false,
    partitionsConsumedConcurrently: 1,
    async eachBatch({ batch, heartbeat, isRunning, isStale, resolveOffset }) {
      const active = () => !signal.aborted && isRunning() && !isStale();
      const { topic, partition } = batch;

      for (const message of batch.messages) {
        if (!active()) return;
        const position = { topic, partition, offset: message.offset };
        const accounts = parseBalanceUpdated(message.value);

        if (accounts === null) {
          logger.warn(position, 'Ignoring invalid BalanceUpdated');
        } else {
          while (active()) {
            try {
              await repository.apply(position, accounts);
              break;
            } catch (error) {
              logger.error({ ...position, err: error }, 'Failed to apply BalanceUpdated');
              await heartbeat();
              try {
                await retryDelay(1000, undefined, { signal });
              } catch (error) {
                if (signal.aborted && error.name === 'AbortError') return;
                throw error;
              }
            }
          }
        }

        if (!active()) return;
        await heartbeat();
        await consumer.commitOffsets([
          { topic, partition, offset: (BigInt(message.offset) + 1n).toString() },
        ]);
        resolveOffset(message.offset);
      }
    },
  });
}
