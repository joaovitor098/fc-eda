# WalletCore e Balances

O WalletCore (Go) registra clientes, contas e transferências no esquema MySQL `wallet`. Ao registrar uma transferência, o produtor enfileira `TransactionCreated` no tópico `transactions` e `BalanceUpdated` no tópico `balances`, sem aguardar a confirmação do broker. Uma resposta HTTP `200` indica que a API aceitou a operação, enquanto a entrega ao Kafka e a atualização da projeção acontecem de forma assíncrona.

O Balances (Node.js, pnpm e Fastify) consome apenas `balances` e mantém a projeção no esquema MySQL `balances`. Cada `BalanceUpdated` contém os IDs das duas contas e seus saldos finais. Uma Unit of Work executa os dois upserts e registra o offset aplicado na mesma transação MySQL. Se uma escrita falhar, a Unit of Work reverte a transação. O consumidor confirma o offset no Kafka após o commit. O GET lê a projeção local, que pode levar alguns instantes para refletir uma transferência.

## Subir a stack

Com Docker e Docker Compose instalados, execute na raiz do monorepo:

```sh
docker-compose up -d --build
```

O Compose aguarda o Kafka e o MySQL, cria os tópicos `transactions` e `balances`, aplica as migrations dos dois esquemas e executa os seeds antes de iniciar cada aplicação. Use `docker-compose ps -a` para conferir os serviços, incluindo os inicializadores de execução única. Na primeira subida, aguarde a compilação do WalletCore e a mensagem `Server is running` em `docker-compose logs goapp`. Para listar os tópicos:

```sh
docker-compose exec kafka kafka-topics --bootstrap-server kafka:29092 --list
```

## APIs

| Serviço | Método e rota | Corpo JSON | Sucesso |
| --- | --- | --- | --- |
| WalletCore · `http://localhost:8080` | `POST /clients` | `{"name":"John Doe","email":"john@j.com"}` | `200` com `ID` do cliente |
| WalletCore · `http://localhost:8080` | `POST /accounts` | `{"client_id":"<UUID do cliente>"}` | `200` com `ID` da conta |
| WalletCore · `http://localhost:8080` | `POST /transactions` | `{"account_id_from":"<UUID de origem>","account_id_to":"<UUID de destino>","amount":1}` | `200` com os dados da transferência |
| Balances · `http://localhost:3003` | `GET /balances/:account_id` | — | `200` com `{"account_id":"<UUID da conta>","balance":100}` |

Envie `Content-Type: application/json` nos POSTs. O GET retorna `400` quando o ID não é um UUID válido e `404` quando a conta ainda não está na projeção.

## Coleção Postman

Baixe o [arquivo JSON da coleção](api/postman/walletcore-balances.postman_collection.json) e selecione-o em **Import** no Postman. A coleção contém as pastas **WalletCore** e **Balances**. As variáveis `walletcore_url` e `balances_url` configuram as URLs dos serviços. Os IDs das contas dos seeds vêm preenchidos e a requisição **Registrar transferência** envia 1. Para criar uma conta, preencha `client_id` com o ID retornado por **Criar cliente**.

## Verificar o fluxo completo manualmente

Em uma instalação limpa, use as duas pastas da coleção importada:

1. Na pasta **Balances**, consulte a conta de origem `f8df753c-3b58-43aa-8016-12aaa4f1ea3e` e a conta de destino `0216ea38-524f-4e85-8743-d484a8f7538e`. Confira os saldos numéricos de **100** e **50**.
2. Na pasta **WalletCore**, execute **Registrar transferência** com as contas dos seeds e `amount` igual a 1. Confira o HTTP `200`.
3. Confira o `TransactionCreated` em `transactions` e o `BalanceUpdated` em `balances` no Control Center em `http://localhost:9021` ou com os comandos abaixo.
4. Repita as consultas no Balances até observar **99** na origem e **51** no destino. Se os saldos não mudarem, verifique se o evento chegou ao Kafka e consulte `docker-compose logs goapp balances`.
5. Para verificar a inserção na projeção, crie um cliente e uma conta no WalletCore. Consulte o novo UUID no Balances e confira o `404`. Transfira 1 da conta de origem para a nova conta, substituindo `account_id_to` no corpo da requisição. Consulte novamente a nova conta até obter `200` com saldo **1**.
6. Execute `docker-compose down` e depois `docker-compose up -d`. Consulte os saldos novamente e confirme que correspondem aos valores observados antes de desligar a stack. Se você reutilizar dados de uma execução anterior, compare as variações a partir dos saldos observados antes de enviar a transferência.

Em uma instalação limpa, estes comandos leem o primeiro evento de cada tópico:

```sh
docker-compose exec kafka kafka-console-consumer --bootstrap-server kafka:29092 --topic transactions --from-beginning --max-messages 1 --timeout-ms 10000
docker-compose exec kafka kafka-console-consumer --bootstrap-server kafka:29092 --topic balances --from-beginning --max-messages 1 --timeout-ms 10000
```

## Testes automatizados

Para rodar os testes unitários do Balances, use Node.js 24 e pnpm:

```sh
cd balances
pnpm install
pnpm test
```

Com o MySQL da stack em execução e as migrations aplicadas, rode o teste de integração a partir de `balances/`:

```sh
MYSQL_HOST=127.0.0.1 MYSQL_PORT=3306 MYSQL_DATABASE=balances \
  MYSQL_USER=root MYSQL_PASSWORD=root pnpm test:integration
```

O teste usa tabelas temporárias para verificar upsert, reentrega e rollback sem alterar os dados da demonstração. A credencial de teste precisa poder criar tabelas temporárias.
