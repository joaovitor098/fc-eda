#!/bin/sh
set -eu

for migration in /init/wallet/[0-9]*.sql /init/balances/[0-9]*.sql; do
    mysql --protocol=TCP --host=mysql --user=root < "$migration"
done

for seed in /init/wallet/seed.sql /init/balances/seed.sql; do
    mysql --protocol=TCP --host=mysql --user=root < "$seed"
done

# Validate the same credentials and TCP path used by the Balances app.
MYSQL_PWD=balances mysql --protocol=TCP --host=mysql --user=balances \
    --database=balances --execute='SELECT account_id FROM balances LIMIT 1'
