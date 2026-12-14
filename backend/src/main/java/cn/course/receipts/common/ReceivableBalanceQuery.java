package cn.course.receipts.common;

import java.math.BigDecimal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class ReceivableBalanceQuery {
  /** Also usable by A; VOID history never contributes to effective receipts. */
  public static final String EFFECTIVE_ALLOCATION =
      "SELECT a.receivable_id,SUM(a.amount) allocated FROM payment_allocation a JOIN payment p ON"
          + " p.id=a.payment_id WHERE p.status='ACTIVE' GROUP BY a.receivable_id";

  private final JdbcTemplate db;

  public ReceivableBalanceQuery(JdbcTemplate db) {
    this.db = db;
  }

  public BigDecimal outstanding(long receivableId) {
    BigDecimal n =
        db.queryForObject(
            "SELECT r.amount-COALESCE(x.allocated,0) FROM receivable r LEFT JOIN ("
                + EFFECTIVE_ALLOCATION
                + ") x ON x.receivable_id=r.id WHERE r.id=?",
            BigDecimal.class,
            receivableId);
    Inputs.nonnegative(n);
    return n;
  }
}
