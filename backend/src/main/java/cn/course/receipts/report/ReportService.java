package cn.course.receipts.report;

import cn.course.receipts.common.*;
import java.math.BigDecimal;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.util.MultiValueMap;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class ReportService {
  private final JdbcTemplate db;
  private final Clock clock;

  public ReportService(JdbcTemplate db, Clock clock) {
    this.db = db;
    this.clock = clock;
  }

  public Object summary(Long customerId) {
    LocalDate today = LocalDate.now(clock);
    var result = new LinkedHashMap<String, Object>();
    result.put("asOfDate", today.toString());
    if (customerId != null) {
      var customer =
          db.queryForList("SELECT name FROM customer WHERE id=?", String.class, customerId);
      if (customer.isEmpty()) throw ApiException.missing();
      result.put("customerId", customerId.toString());
      result.put("customerName", customer.get(0));
    }
    Object[] filter = customerId == null ? new Object[0] : new Object[] {customerId};
    BigDecimal contracts =
        sum(
            "SELECT COALESCE(SUM(amount),0) FROM contract WHERE status='ACTIVE'"
                + (customerId == null ? "" : " AND customer_id=?"),
            filter);
    BigDecimal receivables =
        sum(
            "SELECT COALESCE(SUM(r.amount),0) FROM receivable r JOIN contract c ON"
                + " c.id=r.contract_id WHERE 1=1"
                + (customerId == null ? "" : " AND c.customer_id=?"),
            filter);
    BigDecimal received =
        sum(
            "SELECT COALESCE(SUM(amount),0) FROM payment WHERE status='ACTIVE'"
                + (customerId == null ? "" : " AND customer_id=?"),
            filter);
    BigDecimal allocated =
        sum(
            "SELECT COALESCE(SUM(a.amount),0) FROM payment_allocation a JOIN payment p ON"
                + " p.id=a.payment_id WHERE p.status='ACTIVE'"
                + (customerId == null ? "" : " AND p.customer_id=?"),
            filter);
    String balances =
        "SELECT r.amount-COALESCE(x.allocated,0) outstanding,r.due_date FROM receivable r JOIN"
            + " contract c ON c.id=r.contract_id LEFT JOIN ("
            + ReceivableBalanceQuery.EFFECTIVE_ALLOCATION
            + ") x ON x.receivable_id=r.id WHERE 1=1"
            + (customerId == null ? "" : " AND c.customer_id=?");
    // Both sums and minimum checks stay in DECIMAL SQL; negatives cannot disappear in a total.
    BigDecimal overdue =
        db.query(
            "SELECT COALESCE(MIN(outstanding),0) minimum_balance, COALESCE(SUM(CASE WHEN due_date <"
                + " ? AND outstanding > 0 THEN outstanding ELSE 0 END),0) overdue FROM ("
                + balances
                + ") b",
            rs -> {
              rs.next();
              Inputs.nonnegative(rs.getBigDecimal("minimum_balance"));
              return rs.getBigDecimal("overdue");
            },
            customerId == null ? new Object[] {today} : new Object[] {today, customerId});
    BigDecimal outstanding = receivables.subtract(allocated),
        unallocated = received.subtract(allocated);
    Inputs.nonnegative(outstanding);
    Inputs.nonnegative(unallocated);
    result.put("contractAmount", Inputs.amount(contracts));
    result.put("receivableAmount", Inputs.amount(receivables));
    result.put("receivedAmount", Inputs.amount(received));
    result.put("allocatedAmount", Inputs.amount(allocated));
    result.put("outstandingAmount", Inputs.amount(outstanding));
    result.put("unallocatedAmount", Inputs.amount(unallocated));
    result.put("overdueAmount", Inputs.amount(overdue));
    return result;
  }

  private BigDecimal sum(String sql, Object[] args) {
    return db.queryForObject(sql, BigDecimal.class, args);
  }

  public Object daily(MultiValueMap<String, String> params) {
    Inputs.query(params, "dateFrom", "dateTo", "customerId");
    LocalDate from = Inputs.date(params.getFirst("dateFrom"), "dateFrom"),
        to = Inputs.date(params.getFirst("dateTo"), "dateTo");
    if (from.isAfter(to) || ChronoUnit.DAYS.between(from, to) >= 366)
      throw ApiException.validation("dateTo");
    var args = new ArrayList<Object>();
    args.add(from);
    args.add(to);
    String filter = "";
    if (params.containsKey("customerId")) {
      args.add(Inputs.id(params.getFirst("customerId"), "customerId"));
      filter = " AND customer_id=?";
    }
    var values = new HashMap<LocalDate, Map<String, Object>>();
    db.query(
        "SELECT payment_date, SUM(amount) received,COUNT(*) number FROM payment WHERE"
            + " status='ACTIVE' AND payment_date BETWEEN ? AND ?"
            + filter
            + " GROUP BY payment_date ORDER BY payment_date",
        rs -> {
          LocalDate date = rs.getDate(1).toLocalDate();
          values.put(
              date,
              Map.of(
                  "date",
                  date.toString(),
                  "receivedAmount",
                  Inputs.amount(rs.getBigDecimal(2)),
                  "paymentCount",
                  rs.getLong(3)));
        },
        args.toArray());
    var result = new ArrayList<Map<String, Object>>();
    for (LocalDate date = from; !date.isAfter(to); date = date.plusDays(1))
      result.add(
          values.getOrDefault(
              date, Map.of("date", date.toString(), "receivedAmount", "0.00", "paymentCount", 0)));
    return result;
  }
}
