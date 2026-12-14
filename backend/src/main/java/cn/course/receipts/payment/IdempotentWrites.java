package cn.course.receipts.payment;

import cn.course.receipts.common.*;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.*;
import org.springframework.transaction.support.TransactionTemplate;

/** Duplicate-key recovery is outside the failed transaction, never inside it. */
@Component
public class IdempotentWrites {
  public record Result(int status, JsonNode body) {}

  private static final class ExistingKey extends RuntimeException {}

  private final JdbcTemplate db;
  private final ObjectMapper json;
  private final TransactionTemplate write, read;

  public IdempotentWrites(JdbcTemplate db, ObjectMapper json, PlatformTransactionManager manager) {
    this.db = db;
    this.json = json;
    write = new TransactionTemplate(manager);
    write.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    write.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    read = new TransactionTemplate(manager);
    read.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    read.setReadOnly(true);
    read.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
  }

  public Result execute(
      String key, String path, JsonNode request, int status, Supplier<Object> action) {
    if (key == null
        || !key.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"))
      throw ApiException.validation("Idempotency-Key");
    String normalized = key.toLowerCase(Locale.ROOT), hash = hash(request);
    try {
      return write.execute(
          tx -> {
            try {
              db.update(
                  "INSERT INTO api_idempotency(request_key,http_method,request_path,request_hash)"
                      + " VALUES (?,'POST',?,?)",
                  normalized,
                  path,
                  hash);
            } catch (DuplicateKeyException ex) {
              throw new ExistingKey();
            }
            JsonNode response = json.valueToTree(Api.ok(action.get()));
            db.update(
                "UPDATE api_idempotency SET response_status=?,response_body=? WHERE request_key=?",
                status,
                response.toString(),
                normalized);
            return new Result(status, response);
          });
    } catch (ExistingKey ex) {
      return read.execute(
          tx ->
              db.query(
                  "SELECT http_method,request_path,request_hash,response_status,response_body FROM"
                      + " api_idempotency WHERE request_key=?",
                  rs -> {
                    if (!rs.next())
                      throw new ApiException(503, "RETRYABLE_CONFLICT", "幂等记录暂不可读，请重试");
                    if (!"POST".equals(rs.getString(1))
                        || !path.equals(rs.getString(2))
                        || !hash.equals(rs.getString(3)))
                      throw ApiException.conflict("IDEMPOTENCY_CONFLICT", "同一幂等键不能用于不同请求");
                    int stored = rs.getInt(4);
                    String response = rs.getString(5);
                    if (stored == 0 || response == null) throw ApiException.consistency();
                    try {
                      return new Result(stored, json.readTree(response));
                    } catch (Exception broken) {
                      throw ApiException.consistency();
                    }
                  },
                  normalized));
    }
  }

  private String hash(JsonNode node) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256")
                  .digest(canonical(node).toString().getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException ex) {
      throw new IllegalStateException(ex);
    }
  }

  private JsonNode canonical(JsonNode n) {
    if (n.isObject()) {
      ObjectNode o = json.createObjectNode();
      var keys = new TreeSet<String>();
      n.fieldNames().forEachRemaining(keys::add);
      keys.forEach(k -> o.set(k, canonical(n.get(k))));
      return o;
    }
    if (n.isArray()) {
      ArrayNode a = json.createArrayNode();
      n.forEach(v -> a.add(canonical(v)));
      return a;
    }
    return n;
  }
}
