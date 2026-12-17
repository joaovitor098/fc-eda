import Fastify from 'fastify';
import { isUuid } from './balance-updated.js';

export function createHttpServer(repository, options) {
  const app = Fastify(options);

  async function getBalance(request, reply) {
    const accountId = request.params.account_id;
    if (!isUuid(accountId)) {
      return reply.code(400).send({ message: 'Invalid account_id' });
    }
    const balance = await repository.find(accountId.toLowerCase());
    if (!balance) {
      return reply.code(404).send({ message: 'Account not found' });
    }
    return balance;
  }

  app.get('/balances', getBalance);
  app.get('/balances/:account_id', getBalance);
  return app;
}
