-- B-owned tables, covenant v1.0. Requires A-owned V1 tables.
CREATE TABLE payment (
  id BIGINT NOT NULL AUTO_INCREMENT,
  payment_no VARCHAR(40) NOT NULL,
  customer_id BIGINT NOT NULL,
  payment_date DATE NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  method VARCHAR(24) NOT NULL,
  reference_no VARCHAR(80) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  active_reference_no VARCHAR(80) GENERATED ALWAYS AS
    (CASE WHEN status = 'ACTIVE' THEN reference_no ELSE NULL END) STORED,
  note VARCHAR(500) NULL,
  void_reason VARCHAR(500) NULL,
  voided_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_payment_payment_no (payment_no),
  UNIQUE KEY uk_payment_active_reference_no (active_reference_no),
  KEY idx_payment_customer_date (customer_id, payment_date),
  CONSTRAINT fk_payment_customer FOREIGN KEY (customer_id) REFERENCES customer (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_payment_amount CHECK (amount > 0),
  CONSTRAINT chk_payment_method CHECK (method IN ('BANK_TRANSFER', 'CASH', 'CHECK', 'OTHER')),
  CONSTRAINT chk_payment_status CHECK (status IN ('ACTIVE', 'VOID')),
  CONSTRAINT chk_payment_void CHECK (
    (status = 'ACTIVE' AND void_reason IS NULL AND voided_at IS NULL) OR
    (status = 'VOID' AND void_reason IS NOT NULL AND voided_at IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE payment_allocation (
  id BIGINT NOT NULL AUTO_INCREMENT,
  payment_id BIGINT NOT NULL,
  receivable_id BIGINT NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_allocation_payment (payment_id),
  KEY idx_allocation_receivable (receivable_id),
  CONSTRAINT fk_allocation_payment FOREIGN KEY (payment_id) REFERENCES payment (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_allocation_receivable FOREIGN KEY (receivable_id) REFERENCES receivable (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_allocation_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE api_idempotency (
  request_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  http_method VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_path VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  response_status SMALLINT UNSIGNED NULL,
  response_body JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (request_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
