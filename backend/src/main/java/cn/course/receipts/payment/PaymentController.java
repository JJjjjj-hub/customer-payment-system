package cn.course.receipts.payment;

import cn.course.receipts.common.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.ResponseEntity;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/payments")
public class PaymentController {
  private final IdempotentWrites writes;
  private final PaymentService service;
  private final PaymentQueries queries;

  public PaymentController(
      IdempotentWrites writes, PaymentService service, PaymentQueries queries) {
    this.writes = writes;
    this.service = service;
    this.queries = queries;
  }

  @PostMapping
  public ResponseEntity<?> create(
      @RequestBody JsonNode body,
      @RequestHeader(value = "Idempotency-Key", required = false) String key,
      @RequestParam MultiValueMap<String, String> params) {
    Inputs.query(params);
    var r = writes.execute(key, "/api/payments", body, 201, () -> service.create(body));
    return ResponseEntity.status(r.status()).body(r.body());
  }

  @PostMapping("/{id}/allocations")
  public ResponseEntity<?> allocate(
      @PathVariable String id,
      @RequestBody JsonNode body,
      @RequestHeader(value = "Idempotency-Key", required = false) String key,
      @RequestParam MultiValueMap<String, String> params) {
    Inputs.query(params);
    long paymentId = Inputs.id(id, "id");
    var r =
        writes.execute(
            key,
            "/api/payments/" + paymentId + "/allocations",
            body,
            200,
            () -> service.allocate(paymentId, body));
    return ResponseEntity.status(r.status()).body(r.body());
  }

  @PostMapping("/{id}/void")
  public ResponseEntity<?> voidPayment(
      @PathVariable String id,
      @RequestBody JsonNode body,
      @RequestHeader(value = "Idempotency-Key", required = false) String key,
      @RequestParam MultiValueMap<String, String> params) {
    Inputs.query(params);
    long paymentId = Inputs.id(id, "id");
    var r =
        writes.execute(
            key,
            "/api/payments/" + paymentId + "/void",
            body,
            200,
            () -> service.voidPayment(paymentId, body));
    return ResponseEntity.status(r.status()).body(r.body());
  }

  @GetMapping
  public Object list(@RequestParam MultiValueMap<String, String> params) {
    return Api.ok(queries.list(params));
  }

  @GetMapping("/{id}")
  public Object detail(
      @PathVariable String id, @RequestParam MultiValueMap<String, String> params) {
    Inputs.query(params);
    return Api.ok(queries.detail(Inputs.id(id, "id")));
  }
}
