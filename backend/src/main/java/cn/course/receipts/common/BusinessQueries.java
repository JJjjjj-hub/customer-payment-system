package cn.course.receipts.common;

import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.util.MultiValueMap;

public final class BusinessQueries {
  private BusinessQueries() {}

  public record Page<T>(List<T> items, int page, int size, long total) {}

  public static String businessNo(JsonNode body, String field, int max) {
    String value = Inputs.text(body, field, true, max);
    if (!value.matches("[A-Za-z0-9-]+")) throw ApiException.validation(field);
    return value.toUpperCase(Locale.ROOT);
  }

  public static long version(JsonNode body) {
    JsonNode value = body.get("version");
    if (value == null || !value.isIntegralNumber() || !value.canConvertToLong()
        || value.longValue() < 0 || value.longValue() > 0xffff_ffffL) {
      throw ApiException.validation("version");
    }
    return value.longValue();
  }

  public static void requireVersion(long actual, long expected) {
    if (actual != expected) throw ApiException.conflict("STALE_VERSION", "记录已被修改，请刷新后重试");
  }

  public static void requireUpdated(int count) {
    if (count == 0) throw ApiException.conflict("STALE_VERSION", "记录已被修改，请刷新后重试");
  }

  public static void requireActiveCustomer(String status) {
    if (!"ACTIVE".equals(status)) {
      throw ApiException.conflict("CUSTOMER_INACTIVE", "客户已停用");
    }
  }

  public static void requireActiveContract(String status) {
    if (!"ACTIVE".equals(status)) {
      throw ApiException.conflict("CONTRACT_STATE_CONFLICT", "合同已取消");
    }
  }

  public static BigDecimal scheduledAmount(JdbcTemplate db, long contractId) {
    return db.queryForObject(
        "SELECT COALESCE(SUM(amount), 0) FROM receivable WHERE contract_id = ?",
        BigDecimal.class, contractId);
  }

  public static void requireWithinContract(BigDecimal scheduled, BigDecimal contractAmount) {
    if (scheduled.compareTo(contractAmount) > 0) {
      throw ApiException.conflict("CONTRACT_AMOUNT_EXCEEDED", "应收合计不得超过合同金额");
    }
  }

  public static <T> T required(List<T> rows) {
    if (rows.isEmpty()) throw ApiException.missing();
    return rows.get(0);
  }

  public static long insert(JdbcTemplate db, String sql, Object... parameters) {
    var key = new GeneratedKeyHolder();
    db.update(connection -> {
      PreparedStatement statement = connection.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
      for (int i = 0; i < parameters.length; i++) {
        statement.setObject(i + 1, parameters[i]);
      }
      return statement;
    }, key);
    if (key.getKey() == null) throw ApiException.consistency();
    return key.getKey().longValue();
  }

  public static final class Filters {
    private final int page;
    private final int size;
    private final List<String> clauses = new ArrayList<>();
    private final List<Object> args = new ArrayList<>();

    public Filters(MultiValueMap<String, String> query) {
      page = Inputs.page(query.getFirst("page"), "page", 1, Integer.MAX_VALUE);
      size = Inputs.page(query.getFirst("size"), "size", 20, 100);
    }

    public void add(String clause, Object... values) {
      clauses.add(clause);
      args.addAll(List.of(values));
    }

    public void keyword(String term, String numberColumn, String nameColumn) {
      if (term == null || term.isBlank()) return;
      String pattern = "%" + term.strip().replace("!", "!!").replace("%", "!%")
          .replace("_", "!_") + "%";
      add("(" + numberColumn + " LIKE ? ESCAPE '!' OR " + nameColumn + " LIKE ? ESCAPE '!')",
          pattern, pattern);
    }

    public <T> Page<T> fetch(
        JdbcTemplate db, String select, String from, String idColumn, RowMapper<T> mapper) {
      String where = clauses.isEmpty() ? "" : " WHERE " + String.join(" AND ", clauses);
      long total = db.queryForObject("SELECT COUNT(*) " + from + where, Long.class, args.toArray());
      long offset = (long) (page - 1) * size;
      if (offset >= total) return new Page<>(List.of(), page, size, total);
      var pageArgs = new ArrayList<>(args);
      pageArgs.add(size);
      pageArgs.add(offset);
      List<T> items = db.query(
          select + " " + from + where + " ORDER BY " + idColumn + " DESC LIMIT ? OFFSET ?",
          mapper, pageArgs.toArray());
      return new Page<>(items, page, size, total);
    }
  }
}
