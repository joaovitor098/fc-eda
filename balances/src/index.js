import { Kafka } from 'kafkajs';
import { startConsumer } from './consumer.js';
import { createHttpServer } from './http.js';
import { createBalancePool, createBalanceRepository } from './repository.js';

const env = process.env;
const pool = createBalancePool(env);
const repository = createBalanceRepository(pool);
const app = createHttpServer(repository, { logger: true });
const consumer = new Kafka({
  clientId: 'balances',
  brokers: (env.KAFKA_BROKERS ?? 'localhost:9092').split(',').map((broker) => broker.trim()),
}).consumer({ groupId: env.KAFKA_GROUP_ID ?? 'balances', allowAutoTopicCreation: false });
const controller = new AbortController();
let shutdownPromise;

function shutdown() {
  controller.abort();
  shutdownPromise ??= (async () => {
    await startup.catch(() => {});
    const results = await Promise.allSettled([consumer.disconnect(), app.close()]);
    await pool.end();
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
    }
  })().catch((error) => {
    app.log.error(error);
    process.exitCode = 1;
  });
  return shutdownPromise;
}

const startup = (async () => {
  await startConsumer({ consumer, repository, logger: app.log, signal: controller.signal });
  if (!controller.signal.aborted) await app.listen({ host: '0.0.0.0', port: 3003 });
})();

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
consumer.on(consumer.events.CRASH, ({ payload }) => {
  if (!payload.restart) {
    app.log.error(payload.error);
    process.exitCode = 1;
    void shutdown();
  }
});
try {
  await startup;
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
  await shutdown();
}
