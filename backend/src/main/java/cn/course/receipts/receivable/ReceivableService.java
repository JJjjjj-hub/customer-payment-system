package cn.course.receipts.receivable;

import static cn.course.receipts.common.BusinessQueries.*;

import cn.course.receipts.common.ApiException;
import cn.course.receipts.common.CustomerWriteLock;
import cn.course.receipts.common.Inputs;
import cn.course.receipts.common.ReceivableBalanceQuery;
import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.MultiValueMap;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class ReceivableService {
  public record Receivable(
      String id, String receivableNo, String contractId, String contractNo, String customerId,
      String customerName, String amount, String receivedAmount, String outstandingAmount,
      LocalDate dueDate, String description, String status, boolean overdue, String createdAt,
      String updatedAt, long version) {}

  private record Plan(BigDecimal amount, LocalDate dueDate, String description) {
    static Plan read(JsonNode body) {
      return new Plan(
          Inputs.money(body, "amount"), Inputs.date(Inputs.rawString(body, "dueDate"), "dueDate"),
          Inputs.text(body, "description", false, 255));
    }
  }

  private record Parent(BigDecimal amount, String status, String customerStatus) {}
  private record Current(long contractId, BigDecimal amount, LocalDate dueDate, long version) {}

  private static final String RECEIVED = "COALESCE(x.allocated, 0)";
  private static final String BALANCE = "(r.amount - " + RECEIVED + ")";
  private static final String SELECT = """
      SELECT r.id, r.receivable_no, r.contract_id, t.contract_no, t.customer_id, c.name AS customer_name,
        r.amount, r.due_date, r.description, r.created_at, r.updated_at, r.version,
      """ + RECEIVED + " AS received_amount, " + BALANCE + " AS outstanding_amount ";
  private static final String FROM = """
      FROM receivable r JOIN contract t ON t.id = r.contract_id JOIN customer c ON c.id = t.customer_id
      LEFT JOIN (
      """ + ReceivableBalanceQuery.EFFECTIVE_ALLOCATION + ") x ON x.receivable_id = r.id";

  private final JdbcTemplate db;
  private final CustomerWriteLock lock;
  private final Clock clock;

  public ReceivableService(JdbcTemplate db, CustomerWriteLock lock, Clock clock) {
    this.db = db;
    this.lock = lock;
    this.clock = clock;
  }

  public Page<Receivable> list(MultiValueMap<String, String> query) {
    Inputs.query(query, "customerId", "contractId", "status", "overdue", "dueFrom", "dueTo",
        "page", "size");
    LocalDate today = LocalDate.now(clock);
    var filters = new Filters(query);
    if (query.containsKey("customerId")) {
      filters.add("t.customer_id = ?", Inputs.id(query.getFirst("customerId"), "customerId"));
    }
    if (query.containsKey("contractId")) {
      filters.add("r.contract_id = ?", Inputs.id(query.getFirst("contractId"), "contractId"));
    }
    if (query.containsKey("status")) {
      String status = Inputs.enumeration(query.getFirst("status"), "status", "UNPAID", "PARTIAL", "PAID");
      filters.add(switch (status) {
        case "UNPAID" -> RECEIVED + " = 0";
        case "PARTIAL" -> RECEIVED + " > 0 AND " + BALANCE + " > 0";
        default -> BALANCE + " = 0";
      });
    }
    if (query.containsKey("overdue")) {
      String overdue = Inputs.enumeration(query.getFirst("overdue"), "overdue", "true", "false");
      String clause = "(" + BALANCE + " > 0 AND r.due_date < ?)";
      filters.add("true".equals(overdue) ? clause : "NOT " + clause, today);
    }
    LocalDate from = query.containsKey("dueFrom") ? Inputs.date(query.getFirst("dueFrom"), "dueFrom") : null;
    LocalDate to = query.containsKey("dueTo") ? Inputs.date(query.getFirst("dueTo"), "dueTo") : null;
    if (from != null && to != null && from.isAfter(to)) throw ApiException.validation("dueTo");
    if (from != null) filters.add("r.due_date >= ?", from);
    if (to != null) filters.add("r.due_date <= ?", to);
    return filters.fetch(db, SELECT, FROM, "r.id", mapper(today));
  }

  public Receivable detail(long id) {
    return required(db.query(SELECT + FROM + " WHERE r.id = ?", mapper(LocalDate.now(clock)), id));
  }

  @Transactional(isolation = Isolation.READ_COMMITTED, rollbackFor = Exception.class)
  public Receivable create(JsonNode body) {
    Inputs.fields(body, "receivableNo", "contractId", "amount", "dueDate", "description");
    String number = businessNo(body, "receivableNo", 40);
    long contractId = Inputs.id(body, "contractId");
    Plan plan = Plan.read(body);
    lock.lock(required(db.queryForList(
        "SELECT customer_id FROM contract WHERE id = ?", Long.class, contractId)));
    Parent parent = parent(contractId);
    requireActiveCustomer(parent.customerStatus());
    requireActiveContract(parent.status());
    requireWithinContract(scheduledAmount(db, contractId).add(plan.amount()), parent.amount());
    long id = insert(db, """
        INSERT INTO receivable (receivable_no, contract_id, amount, due_date, description)
        VALUES (?, ?, ?, ?, ?)
        """, number, contractId, plan.amount(), plan.dueDate(), plan.description());
    return detail(id);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED, rollbackFor = Exception.class)
  public Receivable update(long id, JsonNode body) {
    Inputs.fields(body, "version", "amount", "dueDate", "description");
    long expected = version(body);
    Plan plan = Plan.read(body);
    lock.lock(required(db.queryForList("""
        SELECT t.customer_id FROM receivable r JOIN contract t ON t.id = r.contract_id WHERE r.id = ?
        """, Long.class, id)));
    Current current = required(db.query("""
        SELECT contract_id, amount, due_date, version FROM receivable WHERE id = ?
        """, (rs, row) -> new Current(rs.getLong("contract_id"), rs.getBigDecimal("amount"),
        rs.getObject("due_date", LocalDate.class), rs.getLong("version")), id));
    requireVersion(current.version(), expected);
    boolean changesAmount = current.amount().compareTo(plan.amount()) != 0;
    boolean changesDate = !current.dueDate().equals(plan.dueDate());
    if ((changesAmount || changesDate) && db.queryForObject(
        "SELECT EXISTS (SELECT 1 FROM payment_allocation WHERE receivable_id = ?)", Boolean.class, id)) {
      throw ApiException.conflict("RECEIVABLE_LOCKED", "已有核销历史，应收金额和到期日不可修改");
    }
    Parent parent = parent(current.contractId());
    requireActiveContract(parent.status());
    requireWithinContract(scheduledAmount(db, current.contractId()).subtract(current.amount())
        .add(plan.amount()), parent.amount());
    requireUpdated(db.update("""
        UPDATE receivable SET amount = ?, due_date = ?, description = ?, version = version + 1
        WHERE id = ? AND version = ?
        """, plan.amount(), plan.dueDate(), plan.description(), id, expected));
    return detail(id);
  }

  private Parent parent(long id) {
    return required(db.query("""
        SELECT t.amount, t.status, c.status AS customer_status
        FROM contract t JOIN customer c ON c.id = t.customer_id WHERE t.id = ?
        """, (rs, row) -> new Parent(rs.getBigDecimal("amount"), rs.getString("status"),
        rs.getString("customer_status")), id));
  }

  private static RowMapper<Receivable> mapper(LocalDate today) {
    return (rs, row) -> {
      BigDecimal received = rs.getBigDecimal("received_amount");
      BigDecimal balance = rs.getBigDecimal("outstanding_amount");
      Inputs.nonnegative(balance);
      String status = balance.signum() == 0 ? "PAID" : received.signum() > 0 ? "PARTIAL" : "UNPAID";
      LocalDate dueDate = rs.getObject("due_date", LocalDate.class);
      return new Receivable(
          rs.getString("id"), rs.getString("receivable_no"), rs.getString("contract_id"),
          rs.getString("contract_no"), rs.getString("customer_id"), rs.getString("customer_name"),
          Inputs.amount(rs.getBigDecimal("amount")), Inputs.amount(received), Inputs.amount(balance),
          dueDate, rs.getString("description"), status, balance.signum() > 0 && dueDate.isBefore(today),
          Inputs.timestamp(rs.getObject("created_at", LocalDateTime.class)),
          Inputs.timestamp(rs.getObject("updated_at", LocalDateTime.class)), rs.getLong("version"));
    };
  }
}
