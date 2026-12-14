package cn.course.receipts.receivable;

import cn.course.receipts.common.Api;
import cn.course.receipts.common.Inputs;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.ResponseEntity;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/receivables")
public class ReceivableController {
  private final ReceivableService service;

  public ReceivableController(ReceivableService service) {
    this.service = service;
  }

  @GetMapping
  public Object list(@RequestParam MultiValueMap<String, String> query) {
    return Api.ok(service.list(query));
  }

  @GetMapping("/{id}")
  public Object detail(@PathVariable String id, @RequestParam MultiValueMap<String, String> query) {
    Inputs.query(query);
    return Api.ok(service.detail(Inputs.id(id, "id")));
  }

  @PostMapping
  public ResponseEntity<?> create(
      @RequestBody JsonNode body, @RequestParam MultiValueMap<String, String> query) {
    Inputs.query(query);
    return ResponseEntity.status(201).body(Api.ok(service.create(body)));
  }

  @PutMapping("/{id}")
  public Object update(@PathVariable String id, @RequestBody JsonNode body,
      @RequestParam MultiValueMap<String, String> query) {
    Inputs.query(query);
    return Api.ok(service.update(Inputs.id(id, "id"), body));
  }

}
