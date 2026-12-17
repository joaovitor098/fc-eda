USE wallet;
START TRANSACTION;

INSERT INTO clients (id, name, email, created_at)
SELECT '87495b95-1c7f-4038-ae55-ab36ed6a9411', 'John Doe', 'john@j.com', UTC_TIMESTAMP()
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM clients WHERE id = '87495b95-1c7f-4038-ae55-ab36ed6a9411');

INSERT INTO clients (id, name, email, created_at)
SELECT 'b8872b00-08d8-4a1d-af49-e65c1330b5db', 'Jane Doe', 'jane@example.com', UTC_TIMESTAMP()
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM clients WHERE id = 'b8872b00-08d8-4a1d-af49-e65c1330b5db');

INSERT INTO accounts (id, client_id, balance, created_at)
SELECT 'f8df753c-3b58-43aa-8016-12aaa4f1ea3e', '87495b95-1c7f-4038-ae55-ab36ed6a9411', 100, UTC_TIMESTAMP()
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE id = 'f8df753c-3b58-43aa-8016-12aaa4f1ea3e');

INSERT INTO accounts (id, client_id, balance, created_at)
SELECT '0216ea38-524f-4e85-8743-d484a8f7538e', 'b8872b00-08d8-4a1d-af49-e65c1330b5db', 50, UTC_TIMESTAMP()
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE id = '0216ea38-524f-4e85-8743-d484a8f7538e');

COMMIT;
