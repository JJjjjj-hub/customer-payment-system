package cn.course.receipts;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import cn.course.receipts.common.CustomerWriteLock;
import com.fasterxml.jackson.databind.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.*;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.*;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(classes = {ReceiptsApplication.class, BIntegrationTest.TestClock.class})
@AutoConfigureMockMvc
class BIntegrationTest {
  @TestConfiguration
  static class TestClock {
    @Bean
    @Primary
    Clock testClock() {
      return Clock.fixed(Instant.parse("2026-11-12T04:00:00Z"), ZoneId.of("Asia/Shanghai"));
    }
  }

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry r) {
    assertThat(System.getenv("TEST_DB_DISPOSABLE")).isEqualTo("true");
    r.add("spring.datasource.url", () -> System.getenv("TEST_DB_URL"));
    r.add("spring.datasource.username", () -> "root");
    r.add("spring.datasource.password", () -> "");
    r.add(
        "spring.datasource.hikari.connection-init-sql",
        () -> "SET time_zone='+08:00', innodb_lock_wait_timeout=1");
    r.add("spring.flyway.locations", () -> "classpath:fixtures,classpath:db/migration");
  }

  @Autowired MockMvc http;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate db;
  @Autowired PlatformTransactionManager manager;
  @Autowired CustomerWriteLock customerLock;
  @Autowired DataSource datasource;

  @BeforeEach
  void seed() {
    for (String t :
        List.of(
            "api_idempotency",
            "payment_allocation",
            "payment",
            "receivable",
            "contract",
            "customer")) db.update("DELETE FROM " + t);
    db.update(
        "INSERT INTO customer(id,customer_no,name) VALUES (1,'C-001','客户一'),(2,'C-002','客户二')");
    db.update(
        "INSERT INTO contract(id,contract_no,customer_id,name,amount) VALUES"
            + " (1,'CT-001',1,'合同一',15000),(2,'CT-002',2,'合同二',1000)");
    db.update(
        "INSERT INTO receivable(id,receivable_no,contract_id,amount,due_date) VALUES"
            + " (1,'AR-001',1,10000,'2026-11-11'),(2,'AR-002',1,5000,'2026-12-31'),(3,'AR-003',2,1000,'2026-12-31')");
  }

  String key() {
    return UUID.randomUUID().toString();
  }

  String create(String amount, String allocations) {
    return "{\"customerId\":\"1\",\"paymentDate\":\"2026-11-11\",\"amount\":\""
        + amount
        + "\",\"method\":\"BANK_TRANSFER\",\"referenceNo\":\" bank-001 \",\"note\":\" 一期"
        + " \",\"allocations\":"
        + allocations
        + "}";
  }

  String line(String id, String amount) {
    return "{\"receivableId\":\"" + id + "\",\"amount\":\"" + amount + "\"}";
  }

  MvcResult postJson(String path, String body, String key, int status) throws Exception {
    var req = post(path).contentType("application/json").content(body);
    if (key != null) req.header("Idempotency-Key", key);
    var result = http.perform(req).andReturn();
    assertThat(result.getResponse().getStatus())
        .as(result.getResponse().getContentAsString())
        .isEqualTo(status);
    return result;
  }

  JsonNode body(MvcResult r) throws Exception {
    return json.readTree(r.getResponse().getContentAsByteArray());
  }

  JsonNode data(MvcResult r) throws Exception {
    return body(r).get("data");
  }

  JsonNode getData(String path) throws Exception {
    var r = http.perform(get(path)).andReturn();
    assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
    return data(r);
  }

  void error(String path, String request, String k, int status, String code) throws Exception {
    assertThat(body(postJson(path, request, k, status)).get("code").asText()).isEqualTo(code);
  }

  long count(String table) {
    return db.queryForObject("SELECT COUNT(*) FROM " + table, Long.class);
  }

  @Test
  void manualFixtureAppendVoidAndReplayPreserveHistory() throws Exception {
    String k = key(),
        request = create("5000.00", "[" + line("1", "3000.00") + "," + line("2", "1500.00") + "]");
    var first = postJson("/api/payments", request, k, 201);
    var p = data(first);
    String id = p.get("id").asText();
    assertThat(p.get("id").isTextual()).isTrue();
    assertThat(p.get("amount").asText()).isEqualTo("5000.00");
    assertThat(p.get("allocatedAmount").asText()).isEqualTo("4500.00");
    assertThat(p.get("unallocatedAmount").asText()).isEqualTo("500.00");
    assertThat(p.get("referenceNo").asText()).isEqualTo("BANK-001");
    assertThat(p.get("createdAt").asText()).endsWith("+08:00");
    assertThat(p.get("allocations").size()).isEqualTo(2);
    var appended =
        data(
            postJson(
                "/api/payments/" + id + "/allocations",
                "{\"allocations\":[" + line("1", "500.00") + "]}",
                key(),
                200));
    assertThat(appended.get("allocatedAmount").asText()).isEqualTo("5000.00");
    assertThat(appended.get("allocations").size()).isEqualTo(3);
    String vk = key();
    var v = postJson("/api/payments/" + id + "/void", "{\"reason\":\" 登记有误 \"}", vk, 200);
    assertThat(data(v).get("voidedAt").asText()).isEqualTo("2026-11-12T12:00:00+08:00");
    assertThat(data(v).get("status").asText()).isEqualTo("VOID");
    assertThat(data(v).get("voidReason").asText()).isEqualTo("登记有误");
    assertThat(data(v).get("allocatedAmount").asText()).isEqualTo("0.00");
    assertThat(data(v).get("unallocatedAmount").asText()).isEqualTo("0.00");
    assertThat(count("payment_allocation")).isEqualTo(3);
    assertThat(body(postJson("/api/payments", request, k, 201))).isEqualTo(body(first));
    assertThat(body(postJson("/api/payments/" + id + "/void", "{\"reason\":\" 登记有误 \"}", vk, 200)))
        .isEqualTo(body(v));
    error("/api/payments/" + id + "/void", "{\"reason\":\"再次\"}", key(), 409, "PAYMENT_VOID");
    error(
        "/api/payments/" + id + "/allocations",
        "{\"allocations\":[" + line("1", "1.00") + "]}",
        key(),
        409,
        "PAYMENT_VOID");
    postJson("/api/payments", create("10.00", "[]"), key(), 201);
  }

  @Test
  void businessFailuresRollbackBusinessAndIdempotencyRows() throws Exception {
    error(
        "/api/payments",
        create("50.00", "[" + line("1", "51.00") + "]"),
        key(),
        409,
        "ALLOCATION_EXCEEDS_PAYMENT");
    error(
        "/api/payments",
        create("20000.00", "[" + line("1", "10001.00") + "]"),
        key(),
        409,
        "ALLOCATION_EXCEEDS_RECEIVABLE");
    error(
        "/api/payments",
        create("1000.00", "[" + line("3", "10.00") + "]"),
        key(),
        409,
        "CUSTOMER_MISMATCH");
    error(
        "/api/payments",
        create("1000.00", "[" + line("99", "10.00") + "]"),
        key(),
        404,
        "RESOURCE_NOT_FOUND");
    assertThat(count("payment")).isZero();
    assertThat(count("payment_allocation")).isZero();
    assertThat(count("api_idempotency")).isZero();
    String k = key();
    postJson("/api/payments", create("10.00", "[]"), k, 201);
    error("/api/payments", create("20.00", "[]"), k, 409, "IDEMPOTENCY_CONFLICT");
    error("/api/payments", create("10.00", "[]"), key(), 409, "DUPLICATE_BUSINESS_NO");
    assertThat(count("payment")).isEqualTo(1);
    assertThat(count("api_idempotency")).isEqualTo(1);
  }

  @Test
  void strictJsonValidationAndKeyRules() throws Exception {
    var valid = json.readTree(create("50.00", "[]"));
    for (JsonNode bad :
        List.of(
            json.readTree("50"),
            json.readTree("\"1e2\""),
            json.readTree("\"0.00\""),
            json.readTree("\"-1.00\""),
            json.readTree("\"1.001\""),
            json.readTree("\"10000000000.00\""))) {
      var n = valid.deepCopy();
      ((com.fasterxml.jackson.databind.node.ObjectNode) n).set("amount", bad);
      error("/api/payments", n.toString(), key(), 400, "VALIDATION_ERROR");
    }
    for (String id : List.of("0", "01", "-1", "9223372036854775808")) {
      var n = valid.deepCopy();
      ((com.fasterxml.jackson.databind.node.ObjectNode) n).put("customerId", id);
      error("/api/payments", n.toString(), key(), 400, "VALIDATION_ERROR");
    }
    for (String field : List.of("id", "status", "unexpected")) {
      var n = valid.deepCopy();
      ((com.fasterxml.jackson.databind.node.ObjectNode) n).put(field, "x");
      error("/api/payments", n.toString(), key(), 400, "VALIDATION_ERROR");
    }
    error("/api/payments", create("50.00", "null"), key(), 400, "VALIDATION_ERROR");
    error(
        "/api/payments",
        create("50.00", "[" + line("1", "1.00") + "," + line("1", "2.00") + "]"),
        key(),
        400,
        "VALIDATION_ERROR");
    error("/api/payments", valid.toString(), null, 400, "VALIDATION_ERROR");
    error("/api/payments", valid.toString(), "not-a-uuid", 400, "VALIDATION_ERROR");
    error(
        "/api/payments",
        valid.toString().replace("2026-11-11", "2026-11-13"),
        key(),
        400,
        "VALIDATION_ERROR");
    error(
        "/api/payments",
        valid.toString().replace("2026-11-11", "2026-02-30"),
        key(),
        400,
        "VALIDATION_ERROR");
    assertThat(count("api_idempotency")).isZero();
  }

  @Test
  void inactiveCustomerAndCancelledContractRules() throws Exception {
    String id =
        data(postJson("/api/payments", create("50.00", "[]"), key(), 201)).get("id").asText();
    db.update("UPDATE customer SET status='INACTIVE' WHERE id=1");
    error("/api/payments", create("10.00", "[]"), key(), 409, "CUSTOMER_INACTIVE");
    postJson(
        "/api/payments/" + id + "/allocations",
        "{\"allocations\":[" + line("1", "10.00") + "]}",
        key(),
        200);
    // Deliberately corrupted fixture exercises defensive state validation; A never permits this
    // transition.
    db.update("UPDATE contract SET status='CANCELLED' WHERE id=1");
    error(
        "/api/payments/" + id + "/allocations",
        "{\"allocations\":[" + line("1", "1.00") + "]}",
        key(),
        409,
        "CONTRACT_STATE_CONFLICT");
  }

  @Test
  void summaryDailyAndVoidUseIndependentCurrentEffectiveTotals() throws Exception {
    String id =
        data(postJson(
                "/api/payments",
                create("5000.00", "[" + line("1", "3000.00") + "," + line("2", "1500.00") + "]"),
                key(),
                201))
            .get("id")
            .asText();
    JsonNode summary = getData("/api/reports/summary");
    assertThat(summary.get("asOfDate").asText()).isEqualTo("2026-11-12");
    for (var entry :
        Map.of(
                "contractAmount",
                "16000.00",
                "receivableAmount",
                "16000.00",
                "receivedAmount",
                "5000.00",
                "allocatedAmount",
                "4500.00",
                "outstandingAmount",
                "11500.00",
                "unallocatedAmount",
                "500.00",
                "overdueAmount",
                "7000.00")
            .entrySet())
      assertThat(summary.get(entry.getKey()).asText())
          .as(entry.getKey())
          .isEqualTo(entry.getValue());
    JsonNode customer = getData("/api/reports/customers/1");
    assertThat(customer.get("customerId").asText()).isEqualTo("1");
    assertThat(customer.get("outstandingAmount").asText()).isEqualTo("10500.00");
    JsonNode daily = getData("/api/reports/payments/daily?dateFrom=2026-11-10&dateTo=2026-11-12");
    assertThat(daily.size()).isEqualTo(3);
    assertThat(daily.get(0).get("receivedAmount").asText()).isEqualTo("0.00");
    assertThat(daily.get(1).get("date").asText()).isEqualTo("2026-11-11");
    assertThat(daily.get(1).get("paymentCount").asInt()).isEqualTo(1);
    assertThat(daily.get(1).get("receivedAmount").asText()).isEqualTo("5000.00");
    assertThat(
            getData(
                    "/api/reports/payments/daily?dateFrom=2026-11-11&dateTo=2026-11-11&customerId=2")
                .get(0)
                .get("receivedAmount")
                .asText())
        .isEqualTo("0.00");
    postJson("/api/payments/" + id + "/void", "{\"reason\":\"纠错\"}", key(), 200);
    assertThat(getData("/api/reports/customers/1").get("outstandingAmount").asText())
        .isEqualTo("15000.00");
    assertThat(getData("/api/reports/summary").get("allocatedAmount").asText()).isEqualTo("0.00");
    assertThat(
            getData("/api/reports/payments/daily?dateFrom=2026-11-11&dateTo=2026-11-11")
                .get(0)
                .get("paymentCount")
                .asInt())
        .isZero();
    db.update("UPDATE receivable SET due_date='2026-11-12' WHERE id=1");
    assertThat(getData("/api/reports/summary").get("overdueAmount").asText()).isEqualTo("0.00");
  }

  @Test
  void paymentListFiltersPaginationDetailAndLiteralLike() throws Exception {
    String id =
        data(postJson(
                "/api/payments", create("10.00", "[]").replace("bank-001", "bank_001"), key(), 201))
            .get("id")
            .asText();
    String nextId =
        data(postJson(
                "/api/payments",
                create("20.00", "[]")
                    .replace("bank-001", "bank-002")
                    .replace("2026-11-11", "2026-11-12"),
                key(),
                201))
            .get("id")
            .asText();
    JsonNode list = getData("/api/payments?size=1&page=1");
    assertThat(list.get("total").asInt()).isEqualTo(2);
    assertThat(list.get("items").get(0).get("id").asText()).isEqualTo(nextId);
    assertThat(list.get("items").get(0).has("allocations")).isFalse();
    assertThat(getData("/api/payments?size=1&page=9").get("total").asInt()).isEqualTo(2);
    assertThat(getData("/api/payments?size=1&page=9").get("items").isEmpty()).isTrue();
    assertThat(getData("/api/payments?keyword=%25").get("total").asInt()).isZero();
    assertThat(getData("/api/payments?keyword=_").get("total").asInt()).isEqualTo(1);
    assertThat(
            getData(
                    "/api/payments?customerId=1&dateFrom=2026-11-12&dateTo=2026-11-12&method=BANK_TRANSFER&status=ACTIVE&keyword=BANK-002")
                .get("total")
                .asInt())
        .isEqualTo(1);
    assertThat(getData("/api/payments?customerId=999").get("total").asInt()).isZero();
    assertThat(getData("/api/payments/" + id).get("id").asText()).isEqualTo(id);
    postJson("/api/payments/" + id + "/void", "{\"reason\":\"纠错\"}", key(), 200);
    assertThat(getData("/api/payments?status=VOID").get("total").asInt()).isEqualTo(1);
    assertThat(getData("/api/payments").get("total").asInt()).isEqualTo(2);
  }

  @Test
  void queryValidationEmptyReportsAndMissingResources() throws Exception {
    for (String path :
        List.of(
            "/api/payments?page=0",
            "/api/payments?size=101",
            "/api/payments?sort=id",
            "/api/payments?status=BAD",
            "/api/payments?customerId=01",
            "/api/payments?page=1&page=2",
            "/api/payments?dateFrom=2026-11-12&dateTo=2026-11-11",
            "/api/payments/01",
            "/api/payments/1?unexpected=true",
            "/api/reports/summary?dateFrom=2026-11-11",
            "/api/reports/payments/daily",
            "/api/reports/payments/daily?dateFrom=2025-01-01&dateTo=2026-01-02",
            "/api/reports/payments/daily?dateFrom=2026-11-12&dateTo=2026-11-11")) {
      var r = http.perform(get(path)).andReturn();
      assertThat(r.getResponse().getStatus())
          .as(path + ":" + r.getResponse().getContentAsString())
          .isEqualTo(400);
      assertThat(body(r).get("code").asText()).isEqualTo("VALIDATION_ERROR");
    }
    for (String path : List.of("/api/payments/999", "/api/reports/customers/999")) {
      var r = http.perform(get(path)).andReturn();
      assertThat(r.getResponse().getStatus()).isEqualTo(404);
    }
    assertThat(getData("/api/reports/payments/daily?dateFrom=2024-01-01&dateTo=2024-12-31").size())
        .isEqualTo(366);
    db.update("DELETE FROM receivable");
    db.update("DELETE FROM contract");
    db.update("DELETE FROM customer");
    JsonNode empty = getData("/api/reports/summary");
    empty
        .fields()
        .forEachRemaining(
            e -> {
              if (!e.getKey().equals("asOfDate"))
                assertThat(e.getValue().asText()).isEqualTo("0.00");
            });
  }

  @Test
  void canonicalObjectKeysReplayButArrayOrderAndRouteRemainSignificant() throws Exception {
    String request = create("50.00", "[" + line("1", "10.00") + "," + line("2", "20.00") + "]"),
        k = key();
    var first = postJson("/api/payments", request, k.toUpperCase(Locale.ROOT), 201);
    var node = json.readTree(request);
    var reordered = json.createObjectNode();
    List<String> names = new ArrayList<>();
    node.fieldNames().forEachRemaining(names::add);
    Collections.reverse(names);
    names.forEach(n -> reordered.set(n, node.get(n)));
    assertThat(body(postJson("/api/payments", reordered.toPrettyString(), k, 201)))
        .isEqualTo(body(first));
    var allocations =
        json.createArrayNode()
            .add(node.get("allocations").get(1))
            .add(node.get("allocations").get(0));
    reordered.set("allocations", allocations);
    error("/api/payments", reordered.toString(), k, 409, "IDEMPOTENCY_CONFLICT");
    error(
        "/api/payments/" + data(first).get("id").asText() + "/void",
        "{\"reason\":\"纠错\"}",
        k,
        409,
        "IDEMPOTENCY_CONFLICT");
    assertThat(count("payment")).isEqualTo(1);
    assertThat(count("payment_allocation")).isEqualTo(2);
  }

  @Test
  void concurrentSameKeyCreatesExactlyOnePaymentAndReplaysBothResponses() throws Exception {
    String request = create("5000.00", "[" + line("1", "3000.00") + "]"), k = key();
    var replies =
        race(
            () -> postJson("/api/payments", request, k, 201),
            () -> postJson("/api/payments", request, k, 201));
    assertThat(body(replies.get(0))).isEqualTo(body(replies.get(1)));
    assertThat(count("payment")).isEqualTo(1);
    assertThat(count("payment_allocation")).isEqualTo(1);
    assertThat(count("api_idempotency")).isEqualTo(1);
  }

  @Test
  void concurrentAllocationsNeverOverpayReceivableOrPayment() throws Exception {
    String p1 =
        data(postJson("/api/payments", create("10000.00", "[]"), key(), 201)).get("id").asText();
    String p2 =
        data(postJson(
                "/api/payments",
                create("10000.00", "[]").replace("bank-001", "bank-002"),
                key(),
                201))
            .get("id")
            .asText();
    String request = "{\"allocations\":[" + line("1", "7000.00") + "]}";
    var replies =
        race(
            () -> rawPost("/api/payments/" + p1 + "/allocations", request, key()),
            () -> rawPost("/api/payments/" + p2 + "/allocations", request, key()));
    assertThat(replies.stream().map(r -> r.getResponse().getStatus()).sorted().toList())
        .containsExactly(200, 409);
    var failed =
        replies.stream().filter(r -> r.getResponse().getStatus() == 409).findFirst().orElseThrow();
    assertThat(body(failed).get("code").asText()).isEqualTo("ALLOCATION_EXCEEDS_RECEIVABLE");
    assertThat(count("payment_allocation")).isEqualTo(1);
    assertThat(count("api_idempotency")).isEqualTo(3);
    assertThat(getData("/api/reports/customers/1").get("outstandingAmount").asText())
        .isEqualTo("8000.00");
    // A separate payment contention leaves enough receivable capacity but only one payment balance.
    String p3 =
        data(postJson(
                "/api/payments",
                create("100.00", "[]").replace("bank-001", "bank-003"),
                key(),
                201))
            .get("id")
            .asText();
    replies =
        race(
            () ->
                rawPost(
                    "/api/payments/" + p3 + "/allocations",
                    "{\"allocations\":[" + line("1", "80.00") + "]}",
                    key()),
            () ->
                rawPost(
                    "/api/payments/" + p3 + "/allocations",
                    "{\"allocations\":[" + line("2", "80.00") + "]}",
                    key()));
    assertThat(replies.stream().map(r -> r.getResponse().getStatus()).sorted().toList())
        .containsExactly(200, 409);
    assertThat(getData("/api/payments/" + p3).get("allocatedAmount").asText()).isEqualTo("80.00");
  }

  @Test
  void simulatedAAmountWriteAndBAllocationShareCustomerLock() throws Exception {
    String id =
        data(postJson("/api/payments", create("100.00", "[]"), key(), 201)).get("id").asText();
    var tx = new TransactionTemplate(manager);
    tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    var replies =
        race(
            () ->
                tx.execute(
                    status -> {
                      customerLock.lock(1);
                      long history =
                          db.queryForObject(
                              "SELECT COUNT(*) FROM payment_allocation WHERE receivable_id=1",
                              Long.class);
                      if (history > 0) return "LOCKED";
                      db.update("UPDATE receivable SET amount=50,version=version+1 WHERE id=1");
                      return "UPDATED";
                    }),
            () ->
                rawPost(
                    "/api/payments/" + id + "/allocations",
                    "{\"allocations\":[" + line("1", "100.00") + "]}",
                    key()));
    String outcome = (String) replies.get(0);
    MvcResult response = (MvcResult) replies.get(1);
    if (outcome.equals("UPDATED")) {
      assertThat(response.getResponse().getStatus()).isEqualTo(409);
      assertThat(count("payment_allocation")).isZero();
    } else {
      assertThat(response.getResponse().getStatus()).isEqualTo(200);
      assertThat(
              db.queryForObject(
                  "SELECT amount FROM receivable WHERE id=1", java.math.BigDecimal.class))
          .isEqualByComparingTo("10000.00");
    }
    assertThat(
            db.queryForObject(
                    "SELECT amount FROM receivable WHERE id=1", java.math.BigDecimal.class)
                .subtract(
                    db.queryForObject(
                        "SELECT COALESCE(SUM(amount),0) FROM payment_allocation WHERE"
                            + " receivable_id=1",
                        java.math.BigDecimal.class)))
        .isNotNegative();
  }

  @Test
  void lockTimeoutRollsBackKeyAndSameKeyRetrySucceeds() throws Exception {
    String k = key(), request = create("10.00", "[]");
    try (var connection = datasource.getConnection()) {
      connection.setAutoCommit(false);
      try (var statement =
          connection.prepareStatement("SELECT id FROM customer WHERE id=1 FOR UPDATE")) {
        statement.executeQuery().close();
      }
      error("/api/payments", request, k, 503, "RETRYABLE_CONFLICT");
      assertThat(count("payment")).isZero();
      assertThat(count("api_idempotency")).isZero();
      connection.rollback();
    }
    postJson("/api/payments", request, k, 201);
  }

  @Test
  void failureAfterBusinessInsertRollsBackPaymentAllocationsAndKey() throws Exception {
    String k = key(), request = create("10.00", "[" + line("1", "5.00") + "]");
    db.execute(
        "CREATE TRIGGER reject_response BEFORE UPDATE ON api_idempotency FOR EACH ROW SIGNAL"
            + " SQLSTATE '45000' SET MESSAGE_TEXT='injected response failure'");
    try {
      error("/api/payments", request, k, 500, "INTERNAL_ERROR");
      assertThat(count("payment")).isZero();
      assertThat(count("payment_allocation")).isZero();
      assertThat(count("api_idempotency")).isZero();
    } finally {
      db.execute("DROP TRIGGER reject_response");
    }
    postJson("/api/payments", request, k, 201);
  }

  @Test
  void strictNestedNullLengthsEnumsAndHistoricalReadProtection() throws Exception {
    String request = create("10.00", "[]");
    for (String bad :
        List.of(
            request.replace("BANK_TRANSFER", "UNKNOWN"),
            request.replace("bank-001", "wrong@ref"),
            request.replace("bank-001", "ß"),
            request.replace("一期", "x".repeat(501)),
            request.replace("\"customerId\":\"1\"", "\"customerId\":1"),
            request.replace("\"amount\":\"10.00\"", "\"amount\":\"10.00\",\"amount\":\"20.00\""),
            request + " {}",
            create("10.00", "[" + line("1", "1.00").replace("}", ",\"extra\":true}") + "]")))
      error("/api/payments", bad, key(), 400, "VALIDATION_ERROR");
    var omitted = json.readTree(request);
    ((com.fasterxml.jackson.databind.node.ObjectNode) omitted).remove("allocations");
    String id = data(postJson("/api/payments", omitted.toString(), key(), 201)).get("id").asText();
    for (String bad : List.of("{}", "{\"allocations\":[]}", "{\"allocations\":null}"))
      error("/api/payments/" + id + "/allocations", bad, key(), 400, "VALIDATION_ERROR");
    error("/api/payments/" + id + "/void", "{\"reason\":\"   \"}", key(), 400, "VALIDATION_ERROR");
    for (var builder :
        List.of(
            put("/api/payments/" + id),
            patch("/api/payments/" + id),
            delete("/api/payments/" + id)))
      assertThat(http.perform(builder).andReturn().getResponse().getStatus()).isEqualTo(405);
    assertThat(count("payment")).isEqualTo(1);
    assertThat(db.queryForObject("SELECT SUM(version) FROM customer", Integer.class)).isZero();
    assertThat(db.queryForObject("SELECT SUM(version) FROM receivable", Integer.class)).isZero();
  }

  MvcResult rawPost(String path, String body, String key) throws Exception {
    return http.perform(
            post(path).contentType("application/json").header("Idempotency-Key", key).content(body))
        .andReturn();
  }

  <T> List<T> race(Callable<? extends T> one, Callable<? extends T> two) throws Exception {
    var pool = Executors.newFixedThreadPool(2);
    var ready = new CountDownLatch(2);
    var start = new CountDownLatch(1);
    try {
      List<Future<T>> futures = new ArrayList<>();
      for (var task : List.of(one, two))
        futures.add(
            pool.submit(
                () -> {
                  ready.countDown();
                  if (!start.await(5, TimeUnit.SECONDS))
                    throw new AssertionError("barrier timeout");
                  return task.call();
                }));
      assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
      start.countDown();
      return List.of(
          futures.get(0).get(15, TimeUnit.SECONDS), futures.get(1).get(15, TimeUnit.SECONDS));
    } finally {
      pool.shutdownNow();
      assertThat(pool.awaitTermination(5, TimeUnit.SECONDS)).isTrue();
    }
  }

  @Test
  void sameFailedKeyCanBeCorrectedAndBatchLimitIsEnforced() throws Exception {
    String k = key();
    error(
        "/api/payments",
        create("10.00", "[" + line("1", "11.00") + "]"),
        k,
        409,
        "ALLOCATION_EXCEEDS_PAYMENT");
    postJson("/api/payments", create("10.00", "[" + line("1", "10.00") + "]"), k, 201);
    var huge = json.createArrayNode();
    for (int i = 1; i <= 101; i++) huge.add(json.readTree(line(Integer.toString(i), "1.00")));
    error(
        "/api/payments",
        create("1000.00", huge.toString()).replace("bank-001", "bank-002"),
        key(),
        400,
        "VALIDATION_ERROR");
    String id = db.queryForObject("SELECT id FROM payment", String.class);
    error(
        "/api/payments/" + id + "/allocations",
        "{\"allocations\":" + huge + "}",
        key(),
        400,
        "VALIDATION_ERROR");
    assertThat(count("payment")).isEqualTo(1);
    assertThat(count("api_idempotency")).isEqualTo(1);
  }

  @Test
  void appendAndVoidRacePreservesHistoryAndRestoresBalances() throws Exception {
    String id =
        data(postJson("/api/payments", create("100.00", "[]"), key(), 201)).get("id").asText();
    var replies =
        race(
            () ->
                rawPost(
                    "/api/payments/" + id + "/allocations",
                    "{\"allocations\":[" + line("1", "50.00") + "]}",
                    key()),
            () -> rawPost("/api/payments/" + id + "/void", "{\"reason\":\"纠错\"}", key()));
    assertThat(replies.get(1).getResponse().getStatus()).isEqualTo(200);
    assertThat(replies.get(0).getResponse().getStatus()).isIn(200, 409);
    var p = getData("/api/payments/" + id);
    assertThat(p.get("status").asText()).isEqualTo("VOID");
    assertThat(p.get("allocatedAmount").asText()).isEqualTo("0.00");
    assertThat(count("payment_allocation"))
        .isEqualTo(replies.get(0).getResponse().getStatus() == 200 ? 1 : 0);
    assertThat(getData("/api/reports/customers/1").get("outstandingAmount").asText())
        .isEqualTo("15000.00");
  }

  @Test
  void voidPaymentIsRejectedBeforeInspectingNewTargets() throws Exception {
    String id =
        data(postJson("/api/payments", create("100.00", "[]"), key(), 201)).get("id").asText();
    postJson("/api/payments/" + id + "/void", "{\"reason\":\"纠错\"}", key(), 200);
    error(
        "/api/payments/" + id + "/allocations",
        "{\"allocations\":[" + line("999", "10.00") + "]}",
        key(),
        409,
        "PAYMENT_VOID");
  }

  @Test
  void outputKeepsLargeIdsAndMoneyExactBeyondBrowserIntegerRange() throws Exception {
    db.update(
        "INSERT INTO customer(id,customer_no,name) VALUES (9007199254740993,'C-LARGE','大编号客户')");
    String first =
        create("9999999999.99", "[]")
            .replace("\"customerId\":\"1\"", "\"customerId\":\"9007199254740993\"");
    var p = data(postJson("/api/payments", first, key(), 201));
    assertThat(p.get("customerId").asText()).isEqualTo("9007199254740993");
    assertThat(p.get("amount").asText()).isEqualTo("9999999999.99");
    postJson("/api/payments", first.replace("bank-001", "bank-002"), key(), 201);
    assertThat(getData("/api/reports/customers/9007199254740993").get("receivedAmount").asText())
        .isEqualTo("19999999999.98");
  }

  @Test
  void severalPaymentsCanSettleOneReceivableExactly() throws Exception {
    postJson("/api/payments", create("6000.00", "[" + line("1", "6000.00") + "]"), key(), 201);
    postJson(
        "/api/payments",
        create("4000.00", "[" + line("1", "4000.00") + "]").replace("bank-001", "bank-002"),
        key(),
        201);
    assertThat(getData("/api/reports/customers/1").get("outstandingAmount").asText())
        .isEqualTo("5000.00");
    assertThat(getData("/api/reports/customers/1").get("overdueAmount").asText()).isEqualTo("0.00");
    error(
        "/api/payments",
        create("0.01", "[" + line("1", "0.01") + "]").replace("bank-001", "bank-003"),
        key(),
        409,
        "ALLOCATION_EXCEEDS_RECEIVABLE");
    assertThat(count("payment")).isEqualTo(2);
    assertThat(count("payment_allocation")).isEqualTo(2);
  }
}
