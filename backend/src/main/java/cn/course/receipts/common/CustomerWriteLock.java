package cn.course.receipts.common;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Shared A/B serialization point. Call before balances and child-row locks. */
@Component
public class CustomerWriteLock {
  private final JdbcTemplate db;

  public CustomerWriteLock(JdbcTemplate db) {
    this.db = db;
  }

  public void lock(long customerId) {
    if (!TransactionSynchronizationManager.isActualTransactionActive()
        || TransactionSynchronizationManager.isCurrentTransactionReadOnly())
      throw new IllegalStateException("Customer lock requires an active write transaction");
    if (db.queryForList("SELECT id FROM customer WHERE id=? FOR UPDATE", Long.class, customerId)
        .isEmpty()) throw ApiException.missing();
  }
}
