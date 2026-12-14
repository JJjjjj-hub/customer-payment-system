package cn.course.receipts.customer;

import static cn.course.receipts.common.BusinessQueries.*;

import cn.course.receipts.common.ApiException;
import cn.course.receipts.common.CustomerWriteLock;
import cn.course.receipts.common.Inputs;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDateTime;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.MultiValueMap;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class CustomerService {
  public record Customer(
      String id, String customerNo, String name, String contactName, String phone, String email,
      String address, String status, String note, String createdAt, String updatedAt, long version) {}

  private record Profile(
      String name, String contactName, String phone, String email, String address, String note) {
    static Profile read(JsonNode body) {
      String phone = Inputs.text(body, "phone", false, 32);
      if (phone != null && !phone.matches("[0-9 +()\\-]+")) {
        throw ApiException.validation("phone");
      }
      String email = Inputs.text(body, "email", false, 120);
      if (email != null && !email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")) {
        throw ApiException.validation("email");
      }
      return new Profile(
          Inputs.text(body, "name", true, 120), Inputs.text(body, "contactName", false, 80),
          phone, email, Inputs.text(body, "address", false, 255), Inputs.text(body, "note", false, 500));
    }
  }

  private static final String SELECT = """
      SELECT id, customer_no, name, contact_name, phone, email, address, status, note,
             created_at, updated_at, version
      """;
  private static final RowMapper<Customer> CUSTOMER = (rs, row) -> new Customer(
      rs.getString("id"), rs.getString("customer_no"), rs.getString("name"),
      rs.getString("contact_name"), rs.getString("phone"), rs.getString("email"),
      rs.getString("address"), rs.getString("status"), rs.getString("note"),
      Inputs.timestamp(rs.getObject("created_at", LocalDateTime.class)),
      Inputs.timestamp(rs.getObject("updated_at", LocalDateTime.class)), rs.getLong("version"));

  private final JdbcTemplate db;
  private final CustomerWriteLock lock;

  public CustomerService(JdbcTemplate db, CustomerWriteLock lock) {
    this.db = db;
    this.lock = lock;
  }

  public Page<Customer> list(MultiValueMap<String, String> query) {
    Inputs.query(query, "keyword", "status", "page", "size");
    var filters = new Filters(query);
    filters.keyword(query.getFirst("keyword"), "customer_no", "name");
    if (query.containsKey("status")) {
      filters.add("status = ?", status(query.getFirst("status")));
    }
    return filters.fetch(db, SELECT, "FROM customer", "id", CUSTOMER);
  }

  public Customer detail(long id) {
    return required(db.query(SELECT + " FROM customer WHERE id = ?", CUSTOMER, id));
  }

  @Transactional(isolation = Isolation.READ_COMMITTED, rollbackFor = Exception.class)
  public Customer create(JsonNode body) {
    Inputs.fields(body, "customerNo", "name", "contactName", "phone", "email", "address", "note");
    String number = businessNo(body, "customerNo", 32);
    Profile profile = Profile.read(body);
    long id = insert(db, """
        INSERT INTO customer (customer_no, name, contact_name, phone, email, address, note)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """, number, profile.name(), profile.contactName(), profile.phone(), profile.email(),
        profile.address(), profile.note());
    return detail(id);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED, rollbackFor = Exception.class)
  public Customer update(long id, JsonNode body) {
    Inputs.fields(body, "version", "name", "contactName", "phone", "email", "address", "note");
    long expected = version(body);
    Profile profile = Profile.read(body);
    lock.lock(id);
    requireVersion(detail(id).version(), expected);
    requireUpdated(db.update("""
        UPDATE customer SET name = ?, contact_name = ?, phone = ?, email = ?, address = ?,
          note = ?, version = version + 1 WHERE id = ? AND version = ?
        """, profile.name(), profile.contactName(), profile.phone(), profile.email(),
        profile.address(), profile.note(), id, expected));
    return detail(id);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED, rollbackFor = Exception.class)
  public Customer changeStatus(long id, JsonNode body) {
    Inputs.fields(body, "version", "status");
    long expected = version(body);
    String next = status(Inputs.rawString(body, "status"));
    lock.lock(id);
    Customer current = detail(id);
    requireVersion(current.version(), expected);
    if (next.equals(current.status())) {
      throw ApiException.conflict("STATE_CONFLICT", "客户已处于该状态");
    }
    requireUpdated(db.update("""
        UPDATE customer SET status = ?, version = version + 1 WHERE id = ? AND version = ?
        """, next, id, expected));
    return detail(id);
  }

  private static String status(String status) {
    return Inputs.enumeration(status, "status", "ACTIVE", "INACTIVE");
  }
}
