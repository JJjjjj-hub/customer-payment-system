package cn.course.receipts.contract;

import static cn.course.receipts.common.BusinessQueries.*;

import cn.course.receipts.common.ApiException;
import cn.course.receipts.common.CustomerWriteLock;
import cn.course.receipts.common.Inputs;
import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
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
public class ContractService {
  public record Contract(
      String id, String contractNo, String customerId, String customerName, String name,
      LocalDate signedDate, String amount, String status, String note, String createdAt,
      String updatedAt, long version) {}

  private record Terms(String name, LocalDate signedDate, BigDecimal amount, String note) {
    static Terms read(JsonNode body) {
      JsonNode date = body.get("signedDate");
      LocalDate signedDate = date == null || date.isNull() ? null :
          Inputs.date(Inputs.rawString(body, "signedDate"), "signedDate");
      return new Terms(
          Inputs.text(body, "name", true, 160), signedDate, Inputs.money(body, "amount"),
          Inputs.text(body, "note", false, 500));
    }
  }

  private static final String SELECT = """
      SELECT t.id, t.contract_no, t.customer_id, c.name AS customer_name, t.name,
        t.signed_date, t.amount, t.status, t.note, t.created_at, t.updated_at, t.version
      """;
  private static final String FROM = "FROM contract t JOIN customer c ON c.id = t.customer_id";
  private static final RowMapper<Contract> CONTRACT = (rs, row) -> new Contract(
      rs.getString("id"), rs.getString("contract_no"), rs.getString("customer_id"),
      rs.getString("customer_name"), rs.getString("name"), rs.getObject("signed_date", LocalDate.class),
      Inputs.amount(rs.getBigDecimal("amount")), rs.getString("status"), rs.getString("note"),
      Inputs.timestamp(rs.getObject("created_at", LocalDateTime.class)),
      Inputs.timestamp(rs.getObject("updated_at", LocalDateTime.class)), rs.getLong("version"));

  private final JdbcTemplate db;
  private final CustomerWriteLock lock;

  public ContractService(JdbcTemplate db, CustomerWriteLock lock) {
    this.db = db;
    this.lock = lock;
  }

  public Page<Contract> list(MultiValueMap<String, String> query) {
    Inputs.query(query, "customerId", "status", "keyword", "page", "size");
    var filters = new Filters(query);
    if (query.containsKey("customerId")) {
      filters.add("t.customer_id = ?", Inputs.id(query.getFirst("customerId"), "customerId"));
    }
    if (query.containsKey("status")) {
      filters.add("t.status = ?",
          Inputs.enumeration(query.getFirst("status"), "status", "ACTIVE", "CANCELLED"));
    }
    filters.keyword(query.getFirst("keyword"), "t.contract_no", "t.name");
    return filters.fetch(db, SELECT, FROM, "t.id", CONTRACT);
  }

  public Contract detail(long id) {
    return required(db.query(SELECT + FROM + " WHERE t.id = ?", CONTRACT, id));
  }

  @Transactional(isolation = Isolation.READ_COMMITTED, rollbackFor = Exception.class)
  public Contract create(JsonNode body) {
    Inputs.fields(body, "contractNo", "customerId", "name", "signedDate", "amount", "note");
    String number = businessNo(body, "contractNo", 40);
    long customerId = Inputs.id(body, "customerId");
    Terms terms = Terms.read(body);
    lock.lock(customerId);
    requireActiveCustomer(db.queryForObject(
        "SELECT status FROM customer WHERE id = ?", String.class, customerId));
    long id = insert(db, """
        INSERT INTO contract (contract_no, customer_id, name, signed_date, amount, note)
        VALUES (?, ?, ?, ?, ?, ?)
        """, number, customerId, terms.name(), terms.signedDate(), terms.amount(), terms.note());
    return detail(id);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED, rollbackFor = Exception.class)
  public Contract update(long id, JsonNode body) {
    Inputs.fields(body, "version", "name", "signedDate", "amount", "note");
    long expected = version(body);
    Terms terms = Terms.read(body);
    lockOwner(id);
    Contract current = detail(id);
    requireVersion(current.version(), expected);
    requireActiveContract(current.status());
    requireWithinContract(scheduledAmount(db, id), terms.amount());
    requireUpdated(db.update("""
        UPDATE contract SET name = ?, signed_date = ?, amount = ?, note = ?, version = version + 1
        WHERE id = ? AND version = ?
        """, terms.name(), terms.signedDate(), terms.amount(), terms.note(), id, expected));
    return detail(id);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED, rollbackFor = Exception.class)
  public Contract cancel(long id, JsonNode body) {
    Inputs.fields(body, "version", "status");
    long expected = version(body);
    Inputs.enumeration(Inputs.rawString(body, "status"), "status", "CANCELLED");
    lockOwner(id);
    Contract current = detail(id);
    requireVersion(current.version(), expected);
    requireActiveContract(current.status());
    if (db.queryForObject("SELECT EXISTS (SELECT 1 FROM receivable WHERE contract_id = ?)",
        Boolean.class, id)) {
      throw ApiException.conflict("CONTRACT_STATE_CONFLICT", "已有应收记录的合同不可取消");
    }
    requireUpdated(db.update("""
        UPDATE contract SET status = 'CANCELLED', version = version + 1 WHERE id = ? AND version = ?
        """, id, expected));
    return detail(id);
  }

  private void lockOwner(long id) {
    lock.lock(required(db.queryForList("SELECT customer_id FROM contract WHERE id = ?", Long.class, id)));
  }
}
