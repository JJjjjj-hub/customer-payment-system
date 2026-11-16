package cn.course.receipts.report;

import cn.course.receipts.common.*;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/reports")
public class ReportController {
  private final ReportService reports;

  public ReportController(ReportService reports) {
    this.reports = reports;
  }

  @GetMapping("/summary")
  public Object summary(@RequestParam MultiValueMap<String, String> params) {
    Inputs.query(params);
    return Api.ok(reports.summary(null));
  }

  @GetMapping("/customers/{customerId}")
  public Object customer(
      @PathVariable String customerId, @RequestParam MultiValueMap<String, String> params) {
    Inputs.query(params);
    return Api.ok(reports.summary(Inputs.id(customerId, "customerId")));
  }

  @GetMapping("/payments/daily")
  public Object daily(@RequestParam MultiValueMap<String, String> params) {
    return Api.ok(reports.daily(params));
  }
}
