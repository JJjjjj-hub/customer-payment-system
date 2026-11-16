package cn.course.receipts.payment;

import cn.course.receipts.common.*;
import java.math.BigDecimal;
import java.sql.*;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.*;
import org.springframework.util.MultiValueMap;

@Component
public class PaymentQueries {
  static final String SELECT =
      "SELECT p.*,c.name customer_name,COALESCE(a.allocated,0) allocated FROM payment p JOIN"
          + " customer c ON c.id=p.customer_id LEFT JOIN (SELECT payment_id,SUM(amount) allocated"
          + " FROM payment_allocation GROUP BY payment_id) a ON a.payment_id=p.id";
  private final JdbcTemplate db;

  public PaymentQueries(JdbcTemplate db) {
    this.db = db;
  }

  Map<String, Object> row(ResultSet r, int index) throws SQLException {
    var m = new LinkedHashMap<String, Object>();
    m.put("id", r.getString("id"));
    m.put("paymentNo", r.getString("payment_no"));
    m.put("customerId", r.getString("customer_id"));
    m.put("customerName", r.getString("customer_name"));
    m.put("paymentDate", r.getDate("payment_date").toLocalDate().toString());
    m.put("amount", Inputs.amount(r.getBigDecimal("amount")));
    m.put("method", r.getString("method"));
    m.put("referenceNo", r.getString("reference_no"));
    m.put("status", r.getString("status"));
    m.put("note", r.getString("note"));
    m.put("voidReason", r.getString("void_reason"));
    m.put("voidedAt", Inputs.timestamp(r.getObject("voided_at", java.time.LocalDateTime.class)));
    BigDecimal allocated = r.getBigDecimal("allocated"),
        remaining = r.getBigDecimal("amount").subtract(allocated);
    Inputs.nonnegative(remaining);
    boolean active = "ACTIVE".equals(r.getString("status"));
    m.put("allocatedAmount", Inputs.amount(active ? allocated : BigDecimal.ZERO));
    m.put("unallocatedAmount", Inputs.amount(active ? remaining : BigDecimal.ZERO));
    m.put("createdAt", Inputs.timestamp(r.getObject("created_at", java.time.LocalDateTime.class)));
    m.put("updatedAt", Inputs.timestamp(r.getObject("updated_at", java.time.LocalDateTime.class)));
    return m;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Map<String, Object> detail(long id) {
    var found = db.query(SELECT + " WHERE p.id=?", this::row, id);
    if (found.isEmpty()) throw ApiException.missing();
    var m = found.get(0);
    var rows =
        db.query(
            "SELECT a.*,r.receivable_no FROM payment_allocation a JOIN receivable r ON"
                + " r.id=a.receivable_id WHERE a.payment_id=? ORDER BY a.id",
            (r, i) -> {
              var a = new LinkedHashMap<String, Object>();
              a.put("id", r.getString("id"));
              a.put("receivableId", r.getString("receivable_id"));
              a.put("receivableNo", r.getString("receivable_no"));
              a.put("amount", Inputs.amount(r.getBigDecimal("amount")));
              a.put(
                  "createdAt",
                  Inputs.timestamp(r.getObject("created_at", java.time.LocalDateTime.class)));
              return a;
            },
            id);
    m.put("allocations", rows);
    return m;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Object list(MultiValueMap<String, String> params) {
    Inputs.query(
        params, "customerId", "dateFrom", "dateTo", "method", "status", "keyword", "page", "size");
    int page = Inputs.page(params.getFirst("page"), "page", 1, Integer.MAX_VALUE),
        size = Inputs.page(params.getFirst("size"), "size", 20, 100);
    var args = new ArrayList<Object>();
    var where = new StringBuilder(" WHERE 1=1");
    if (params.containsKey("customerId")) {
      where.append(" AND p.customer_id=?");
      args.add(Inputs.id(params.getFirst("customerId"), "customerId"));
    }
    LocalDate from = null, to = null;
    if (params.containsKey("dateFrom")) {
      from = Inputs.date(params.getFirst("dateFrom"), "dateFrom");
      where.append(" AND p.payment_date>=?");
      args.add(from);
    }
    if (params.containsKey("dateTo")) {
      to = Inputs.date(params.getFirst("dateTo"), "dateTo");
      where.append(" AND p.payment_date<=?");
      args.add(to);
    }
    if (from != null && to != null && from.isAfter(to)) throw ApiException.validation("dateFrom");
    if (params.containsKey("method")) {
      where.append(" AND p.method=?");
      args.add(
          Inputs.enumeration(
              params.getFirst("method"), "method", "BANK_TRANSFER", "CASH", "CHECK", "OTHER"));
    }
    if (params.containsKey("status")) {
      where.append(" AND p.status=?");
      args.add(Inputs.enumeration(params.getFirst("status"), "status", "ACTIVE", "VOID"));
    }
    if (params.containsKey("keyword")) {
      String keyword = params.getFirst("keyword").strip();
      if (keyword.codePointCount(0, keyword.length()) > 80)
        throw ApiException.validation("keyword");
      if (!keyword.isEmpty()) {
        String pattern =
            "%" + keyword.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
        where.append(" AND (p.payment_no LIKE ? ESCAPE '!' OR p.reference_no LIKE ? ESCAPE '!')");
        args.add(pattern);
        args.add(pattern);
      }
    }
    Long total =
        db.queryForObject("SELECT COUNT(*) FROM payment p" + where, Long.class, args.toArray());
    args.add(size);
    args.add(((long) page - 1) * size);
    var items =
        db.query(
            SELECT + where + " ORDER BY p.payment_date DESC,p.id DESC LIMIT ? OFFSET ?",
            this::row,
            args.toArray());
    return Map.of("items", items, "page", page, "size", size, "total", total);
  }
}
