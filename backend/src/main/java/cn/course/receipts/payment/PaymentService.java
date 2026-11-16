package cn.course.receipts.payment;

import cn.course.receipts.common.*;
import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.*;
import org.springframework.jdbc.support.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(
    propagation = Propagation.MANDATORY,
    isolation = Isolation.READ_COMMITTED,
    rollbackFor = Exception.class)
public class PaymentService {
  private final JdbcTemplate db;
  private final CustomerWriteLock customerLock;
  private final ReceivableBalanceQuery balances;
  private final PaymentQueries queries;
  private final Clock clock;

  public PaymentService(
      JdbcTemplate db,
      CustomerWriteLock customerLock,
      ReceivableBalanceQuery balances,
      PaymentQueries queries,
      Clock clock) {
    this.db = db;
    this.customerLock = customerLock;
    this.balances = balances;
    this.queries = queries;
    this.clock = clock;
  }

  public Object create(JsonNode body) {
    var p = PaymentInput.parse(body, clock);
    customerLock.lock(p.customerId());
    String state =
        db.queryForObject("SELECT status FROM customer WHERE id=?", String.class, p.customerId());
    if (!"ACTIVE".equals(state)) throw ApiException.conflict("CUSTOMER_INACTIVE", "停用客户不能新建回款");
    lockTargets(p.customerId(), p.allocations());
    validate(p.amount(), p.allocations());
    String number = "PAY-" + UUID.randomUUID().toString().replace("-", "").toUpperCase(Locale.ROOT);
    KeyHolder key = new GeneratedKeyHolder();
    db.update(
        connection -> {
          var statement =
              connection.prepareStatement(
                  "INSERT INTO"
                      + " payment(payment_no,customer_id,payment_date,amount,method,reference_no,note)"
                      + " VALUES (?,?,?,?,?,?,?)",
                  Statement.RETURN_GENERATED_KEYS);
          statement.setString(1, number);
          statement.setLong(2, p.customerId());
          statement.setObject(3, p.paymentDate());
          statement.setBigDecimal(4, p.amount());
          statement.setString(5, p.method());
          statement.setString(6, p.referenceNo());
          statement.setString(7, p.note());
          return statement;
        },
        key);
    long id = Objects.requireNonNull(key.getKey()).longValue();
    insert(id, p.allocations());
    return queries.detail(id);
  }

  public Object allocate(long id, JsonNode body) {
    Inputs.fields(body, "allocations");
    var lines = PaymentInput.allocations(body, true);
    long customer = owner(id);
    customerLock.lock(customer);
    // State read after the shared customer lock; child locks still follow contract → receivable →
    // payment.
    active(db.queryForMap("SELECT amount,status FROM payment WHERE id=?", id));
    lockTargets(customer, lines);
    var p = lockedPayment(id);
    active(p);
    BigDecimal allocated =
        db.queryForObject(
            "SELECT COALESCE(SUM(amount),0) FROM payment_allocation WHERE payment_id=?",
            BigDecimal.class,
            id);
    validate(((BigDecimal) p.get("amount")).subtract(allocated), lines);
    insert(id, lines);
    db.update("UPDATE payment SET updated_at=? WHERE id=?", now(), id);
    return queries.detail(id);
  }

  public Object voidPayment(long id, JsonNode body) {
    Inputs.fields(body, "reason");
    String reason = Inputs.text(body, "reason", true, 500);
    long customer = owner(id);
    customerLock.lock(customer);
    active(lockedPayment(id));
    var time = now();
    db.update(
        "UPDATE payment SET status='VOID',void_reason=?,voided_at=?,updated_at=? WHERE id=?",
        reason,
        time,
        time,
        id);
    return queries.detail(id);
  }

  private LocalDateTime now() {
    return LocalDateTime.now(clock).withNano(0);
  }

  private long owner(long id) {
    var rows = db.queryForList("SELECT customer_id FROM payment WHERE id=?", Long.class, id);
    if (rows.isEmpty()) throw ApiException.missing();
    return rows.get(0);
  }

  private Map<String, Object> lockedPayment(long id) {
    var rows = db.queryForList("SELECT amount,status FROM payment WHERE id=? FOR UPDATE", id);
    if (rows.isEmpty()) throw ApiException.missing();
    return rows.get(0);
  }

  private void active(Map<String, Object> p) {
    if (!"ACTIVE".equals(p.get("status"))) throw ApiException.conflict("PAYMENT_VOID", "回款已作废");
  }

  private void lockTargets(long customer, List<PaymentInput.Allocation> lines) {
    var contracts = new TreeSet<Long>();
    var receivables = new TreeSet<Long>();
    for (var a : lines) {
      var rows =
          db.queryForList(
              "SELECT r.contract_id,c.customer_id FROM receivable r JOIN contract c ON"
                  + " c.id=r.contract_id WHERE r.id=?",
              a.receivableId());
      if (rows.isEmpty()) throw ApiException.missing();
      var r = rows.get(0);
      if (((Number) r.get("customer_id")).longValue() != customer)
        throw ApiException.conflict("CUSTOMER_MISMATCH", "应收款属于其他客户");
      contracts.add(((Number) r.get("contract_id")).longValue());
      receivables.add(a.receivableId());
    }
    for (long id : contracts) {
      String status =
          db.queryForObject("SELECT status FROM contract WHERE id=? FOR UPDATE", String.class, id);
      if (!"ACTIVE".equals(status))
        throw ApiException.conflict("CONTRACT_STATE_CONFLICT", "目标合同已取消");
    }
    for (long id : receivables)
      db.queryForObject("SELECT id FROM receivable WHERE id=? FOR UPDATE", Long.class, id);
  }

  private void validate(BigDecimal available, List<PaymentInput.Allocation> lines) {
    Inputs.nonnegative(available);
    BigDecimal sum =
        lines.stream()
            .map(PaymentInput.Allocation::amount)
            .reduce(BigDecimal.ZERO, BigDecimal::add);
    if (sum.compareTo(available) > 0)
      throw ApiException.conflict("ALLOCATION_EXCEEDS_PAYMENT", "核销合计超过回款未分配金额");
    for (var a : lines)
      if (a.amount().compareTo(balances.outstanding(a.receivableId())) > 0)
        throw ApiException.conflict("ALLOCATION_EXCEEDS_RECEIVABLE", "核销金额超过应收余额");
  }

  private void insert(long id, List<PaymentInput.Allocation> lines) {
    for (var a : lines)
      db.update(
          "INSERT INTO payment_allocation(payment_id,receivable_id,amount) VALUES (?,?,?)",
          id,
          a.receivableId(),
          a.amount());
  }
}
