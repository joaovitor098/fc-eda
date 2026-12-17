USE balances;

INSERT INTO balances (account_id, balance) VALUES
    ('f8df753c-3b58-43aa-8016-12aaa4f1ea3e', 100),
    ('0216ea38-524f-4e85-8743-d484a8f7538e', 50)
ON DUPLICATE KEY UPDATE balance = balances.balance;
