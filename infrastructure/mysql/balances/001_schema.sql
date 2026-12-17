CREATE DATABASE IF NOT EXISTS balances;
CREATE USER IF NOT EXISTS 'balances'@'%' IDENTIFIED BY 'balances';
GRANT SELECT, INSERT, UPDATE ON balances.* TO 'balances'@'%';
USE balances;

CREATE TABLE IF NOT EXISTS balances (
    account_id CHAR(36) PRIMARY KEY,
    balance DOUBLE NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS kafka_offsets (
    topic VARCHAR(255) NOT NULL,
    partition_id INT NOT NULL,
    last_offset BIGINT NOT NULL,
    PRIMARY KEY (topic, partition_id)
) ENGINE=InnoDB;
