-- Test-only A table fixture copied from covenant v1.0; replace with A migration on integration.
CREATE TABLE customer (
  id BIGINT NOT NULL AUTO_INCREMENT,
  customer_no VARCHAR(32) NOT NULL,
  name VARCHAR(120) NOT NULL,
  contact_name VARCHAR(80) NULL,
  phone VARCHAR(32) NULL,
  email VARCHAR(120) NULL,
  address VARCHAR(255) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  note VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uk_customer_customer_no (customer_no),
  KEY idx_customer_name (name),
  CONSTRAINT chk_customer_status CHECK (status IN ('ACTIVE', 'INACTIVE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE contract (
  id BIGINT NOT NULL AUTO_INCREMENT,
  contract_no VARCHAR(40) NOT NULL,
  customer_id BIGINT NOT NULL,
  name VARCHAR(160) NOT NULL,
  signed_date DATE NULL,
  amount DECIMAL(12,2) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  note VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uk_contract_contract_no (contract_no),
  KEY idx_contract_customer_status (customer_id, status),
  CONSTRAINT fk_contract_customer FOREIGN KEY (customer_id) REFERENCES customer (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_contract_amount CHECK (amount > 0),
  CONSTRAINT chk_contract_status CHECK (status IN ('ACTIVE', 'CANCELLED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE receivable (
  id BIGINT NOT NULL AUTO_INCREMENT,
  receivable_no VARCHAR(40) NOT NULL,
  contract_id BIGINT NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  due_date DATE NOT NULL,
  description VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uk_receivable_receivable_no (receivable_no),
  KEY idx_receivable_contract_due (contract_id, due_date),
  CONSTRAINT fk_receivable_contract FOREIGN KEY (contract_id) REFERENCES contract (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_receivable_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
