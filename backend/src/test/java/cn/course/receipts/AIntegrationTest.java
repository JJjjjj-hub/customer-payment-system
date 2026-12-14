package cn.course.receipts;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest(classes = {ReceiptsApplication.class, BIntegrationTest.TestClock.class})
@AutoConfigureMockMvc
class AIntegrationTest {
  @DynamicPropertySource
  static void configure(DynamicPropertyRegistry properties) {
    BIntegrationTest.properties(properties);
  }

  @Autowired MockMvc http;
  @Autowired ObjectMapper json;

  @Test
  void customerValidatesFiltersAndVersionAndPreservesHistoryWhenDisabled() throws Exception {
    JsonNode created = createCustomer(" a-custom-life ", "客户A_测试");
    String id = created.path("id").asText();
    String path = "/api/customers/" + id;
    assertThat(created.path("customerNo").asText()).isEqualTo("A-CUSTOM-LIFE");
    assertThat(created.path("version").isIntegralNumber()).isTrue();
    assertThat(created.path("createdAt").asText()).endsWith("+08:00");
    assertThat(created.path("note").asText()).isEqualTo("备注");
    assertThat(createContract(id, "A-LIFE", "120.00").path("customerId").asText()).isEqualTo(id);

    assertCode(post("/api/customers"), """
        {"customerNo":"A-CUSTOM-LIFE","name":"重复"}
        """, 409, "DUPLICATE_BUSINESS_NO");
    assertCode(post("/api/customers"), """
        {"customerNo":"A-LIFE-BAD", "name":"坏数据","phone":"abc"}
        """, 400, "VALIDATION_ERROR");
    assertCode(post("/api/customers"), """
        {"customerNo":"A-LIFE-BAD", "name":"坏数据","email":"a@"}
        """, 400, "VALIDATION_ERROR");
    assertCode(post("/api/customers"), """
        {"customerNo":"A-LIFE-BAD", "name":"坏数据","status":"INACTIVE"}
        """, 400, "VALIDATION_ERROR");
    assertThat(read(get("/api/customers").param("keyword", "%")).path("items")).isEmpty();
    assertThat(read(get("/api/customers").param("keyword", "_测试")).path("total").asLong()).isEqualTo(1);
    JsonNode emptyPage = read(get("/api/customers").param("keyword", "A-CUSTOM-LIFE")
        .param("page", "2").param("size", "1"));
    assertThat(emptyPage.path("items")).isEmpty();
    assertThat(emptyPage.path("total").asLong()).isEqualTo(1);

    JsonNode updated = api(put(path), """
        {"version":0,"name":"客户A_测试改"}
        """, 200).path("data");
    assertThat(updated.path("version").asLong()).isEqualTo(1);
    assertThat(updated.get("note").isNull()).isTrue();
    assertCode(put(path), """
        {"version":0,"name":"过期字段"}
        """, 409, "STALE_VERSION");
    assertCode(put(path), """
        {"version":"1","name":"错误版本类型"}
        """, 400, "VALIDATION_ERROR");
    api(patch(path + "/status"), "{\"version\":1,\"status\":\"INACTIVE\"}", 200);
    assertCode(patch(path + "/status"), "{\"version\":2,\"status\":\"INACTIVE\"}",
        409, "STATE_CONFLICT");
    assertCode(post("/api/contracts"), """
        {"contractNo":"A-LIFE-NEW","customerId":"%s","name":"新合同","amount":"1.00"}
        """.formatted(id), 409, "CUSTOMER_INACTIVE");
    assertThat(read(get("/api/contracts").param("customerId", id)).path("total").asLong()).isEqualTo(1);
    assertThat(read(get(path)).path("status").asText()).isEqualTo("INACTIVE");
    assertThat(api(patch(path + "/status"), "{\"version\":2,\"status\":\"ACTIVE\"}", 200)
        .path("data").path("version").asLong()).isEqualTo(3);
    assertThat(api(get(path).param("debug", "true"), null, 400).path("code").asText())
        .isEqualTo("VALIDATION_ERROR");
  }

  @Test
  void contractCancellationAndReceivableEditsRespectTheScheduledTotal() throws Exception {
    String customer = createCustomer("A-CAP-C", "金额上限").path("id").asText();
    String cancelled = createContract(customer, "A-CANCEL", "100.00").path("id").asText();
    String cancelledPath = "/api/contracts/" + cancelled;
    assertThat(api(patch(cancelledPath + "/status"), "{\"version\":0,\"status\":\"CANCELLED\"}", 200)
        .path("data").path("status").asText()).isEqualTo("CANCELLED");
    assertCode(put(cancelledPath), """
        {"version":1,"name":"取消后不得编辑","amount":"100.00"}
        """, 409, "CONTRACT_STATE_CONFLICT");
    assertCode(post("/api/receivables"), receivable("A-CANCEL-R", cancelled, "5.00", "2026-11-12"),
        409, "CONTRACT_STATE_CONFLICT");

    String contract = createContract(customer, "A-CAP-T", "100.00").path("id").asText();
    String path = "/api/contracts/" + contract;
    String receivable = api(post("/api/receivables"),
        receivable("A-CAP-R", contract, "60.00", "2026-11-12"), 201)
        .path("data").path("id").asText();
    assertCode(post("/api/receivables"), receivable("A-CAP-R2", contract, "40.01", "2026-11-13"),
        409, "CONTRACT_AMOUNT_EXCEEDED");
    assertCode(put(path), """
        {"version":0,"name":"低于应收","amount":"59.99"}
        """, 409, "CONTRACT_AMOUNT_EXCEEDED");
    assertCode(patch(path + "/status"), "{\"version\":0,\"status\":\"CANCELLED\"}",
        409, "CONTRACT_STATE_CONFLICT");
    assertCode(put("/api/receivables/" + receivable), """
        {"version":0,"amount":"100.01","dueDate":"2026-11-13"}
        """, 409, "CONTRACT_AMOUNT_EXCEEDED");
    assertThat(api(put("/api/receivables/" + receivable), """
        {"version":0,"amount":"100.00","dueDate":"2026-11-13","description":"新说明"}
        """, 200).path("data").path("version").asLong()).isEqualTo(1);
    assertThat(read(get("/api/contracts").param("customerId", customer).param("status", "ACTIVE"))
        .path("total").asLong()).isEqualTo(1);
  }

  @Test
  void paymentVoidRestoresBalanceButKeepsTheReceivableHistoryLocked() throws Exception {
    String customer = createCustomer("A-FLOW-C", "联调客户").path("id").asText();
    String contract = createContract(customer, "A-FLOW-T", "15000.00").path("id").asText();
    JsonNode first = api(post("/api/receivables"),
        receivable("A-FLOW-R1", contract, "10000.00", "2026-11-11"), 201).path("data");
    JsonNode second = api(post("/api/receivables"),
        receivable("A-FLOW-R2", contract, "5000.00", "2026-11-12"), 201).path("data");
    String firstId = first.path("id").asText();
    assertThat(first.path("overdue").asBoolean()).isTrue();
    assertThat(second.path("overdue").asBoolean()).isFalse(); // Due today is not overdue.
    assertThat(first.path("outstandingAmount").asText()).isEqualTo("10000.00");
    JsonNode payment = api(post("/api/payments").header("Idempotency-Key", key()), """
        {"customerId":"%s","paymentDate":"2026-11-11","amount":"5000.00","method":"CASH",
         "allocations":[{"receivableId":"%s","amount":"3000.00"},
                        {"receivableId":"%s","amount":"1500.00"}]}
        """.formatted(customer, firstId, second.path("id").asText()), 201).path("data");
    assertThat(payment.path("unallocatedAmount").asText()).isEqualTo("500.00");
    JsonNode partial = read(get("/api/receivables").param("customerId", customer)
        .param("contractId", contract).param("status", "PARTIAL").param("overdue", "true")
        .param("dueFrom", "2026-11-11").param("dueTo", "2026-11-11"));
    assertThat(partial.path("total").asLong()).isEqualTo(1);
    assertThat(partial.path("items").get(0).path("receivedAmount").asText()).isEqualTo("3000.00");
    assertThat(partial.path("items").get(0).path("outstandingAmount").asText()).isEqualTo("7000.00");
    assertThat(read(get("/api/reports/customers/" + customer)).path("outstandingAmount").asText())
        .isEqualTo("10500.00");

    api(post("/api/payments/" + payment.path("id").asText() + "/void")
        .header("Idempotency-Key", key()), "{\"reason\":\"测试作废\"}", 200);
    String path = "/api/receivables/" + firstId;
    JsonNode restored = read(get(path));
    assertThat(restored.path("status").asText()).isEqualTo("UNPAID");
    assertThat(restored.path("outstandingAmount").asText()).isEqualTo("10000.00");
    assertThat(read(get("/api/reports/customers/" + customer)).path("outstandingAmount").asText())
        .isEqualTo("15000.00");
    assertCode(put(path), """
        {"version":0,"amount":"10000.00","dueDate":"2026-11-13"}
        """, 409, "RECEIVABLE_LOCKED");
    assertThat(api(put(path), """
        {"version":0,"amount":"10000.00","dueDate":"2026-11-11","description":"保留历史"}
        """, 200).path("data").path("description").asText()).isEqualTo("保留历史");
  }

  @Test
  void receivableEditAndPaymentAllocationShareTheCustomerLock() throws Exception {
    String customer = createCustomer("A-RACE-C", "并发客户").path("id").asText();
    String contract = createContract(customer, "A-RACE-T", "60.00").path("id").asText();
    String id = api(post("/api/receivables"),
        receivable("A-RACE-R", contract, "60.00", "2026-11-13"), 201)
        .path("data").path("id").asText();
    String path = "/api/receivables/" + id;
    MockHttpServletRequestBuilder edit = put(path).contentType("application/json").content("""
        {"version":0,"amount":"40.00","dueDate":"2026-11-13"}
        """);
    MockHttpServletRequestBuilder pay = post("/api/payments").header("Idempotency-Key", key())
        .contentType("application/json").content("""
            {"customerId":"%s","paymentDate":"2026-11-11","amount":"60.00","method":"CASH",
             "allocations":[{"receivableId":"%s","amount":"60.00"}]}
            """.formatted(customer, id));
    var results = race(() -> resultCode(edit), () -> resultCode(pay));
    assertThat(List.of(
        List.of("OK", "ALLOCATION_EXCEEDS_RECEIVABLE"),
        List.of("RECEIVABLE_LOCKED", "OK"))).contains(results);
    JsonNode state = read(get(path));
    if ("OK".equals(results.get(0))) {
      assertThat(state.path("outstandingAmount").asText()).isEqualTo("40.00");
      assertThat(state.path("version").asLong()).isEqualTo(1);
    } else {
      assertThat(state.path("outstandingAmount").asText()).isEqualTo("0.00");
      assertThat(state.path("version").asLong()).isZero();
    }
  }

  private List<String> race(Callable<String> one, Callable<String> two) throws Exception {
    var pool = Executors.newFixedThreadPool(2);
    var ready = new CountDownLatch(2);
    try {
      var a = pool.submit(() -> { ready.countDown(); ready.await(); return one.call(); });
      var b = pool.submit(() -> { ready.countDown(); ready.await(); return two.call(); });
      return List.of(a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS));
    } finally {
      pool.shutdownNow();
    }
  }

  private String resultCode(MockHttpServletRequestBuilder request) throws Exception {
    return json.readTree(http.perform(request).andReturn().getResponse().getContentAsByteArray())
        .path("code").asText();
  }

  private JsonNode createCustomer(String customerNo, String name) throws Exception {
    return api(post("/api/customers"), """
        {"customerNo":"%s","name":"%s","note":" 备注 "}
        """.formatted(customerNo, name), 201).path("data");
  }

  private JsonNode createContract(String customer, String number, String amount) throws Exception {
    return api(post("/api/contracts"), """
        {"customerId":"%s","contractNo":"%s","name":"测试合同","amount":"%s"}
        """.formatted(customer, number, amount), 201).path("data");
  }

  private String receivable(String number, String contract, String amount, String dueDate) {
    return """
        {"receivableNo":"%s","contractId":"%s","amount":"%s","dueDate":"%s"}
        """.formatted(number, contract, amount, dueDate);
  }

  private JsonNode read(MockHttpServletRequestBuilder request) throws Exception {
    return api(request, null, 200).path("data");
  }

  private void assertCode(MockHttpServletRequestBuilder request, String body, int status, String code)
      throws Exception {
    assertThat(api(request, body, status).path("code").asText()).isEqualTo(code);
  }

  private JsonNode api(MockHttpServletRequestBuilder request, String body, int status) throws Exception {
    if (body != null) request.contentType("application/json").content(body);
    var response = http.perform(request).andReturn().getResponse();
    var bytes = response.getContentAsByteArray();
    assertThat(response.getStatus()).as(new String(bytes, java.nio.charset.StandardCharsets.UTF_8))
        .isEqualTo(status);
    return json.readTree(bytes);
  }

  private static String key() {
    return UUID.randomUUID().toString();
  }
}
