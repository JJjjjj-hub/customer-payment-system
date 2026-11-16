package cn.course.receipts.payment;

import cn.course.receipts.common.*;
import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;

record PaymentInput(
    long customerId,
    LocalDate paymentDate,
    BigDecimal amount,
    String method,
    String referenceNo,
    String note,
    List<Allocation> allocations) {
  record Allocation(long receivableId, BigDecimal amount) {}

  static PaymentInput parse(JsonNode n, Clock clock) {
    Inputs.fields(
        n, "customerId", "paymentDate", "amount", "method", "referenceNo", "note", "allocations");
    var date = Inputs.date(Inputs.rawString(n, "paymentDate"), "paymentDate");
    if (date.isAfter(LocalDate.now(clock))) throw ApiException.validation("paymentDate");
    String ref = Inputs.text(n, "referenceNo", false, 80);
    if (ref != null) {
      if (!ref.matches("[A-Za-z0-9/_-]+")) throw ApiException.validation("referenceNo");
      ref = ref.toUpperCase(Locale.ROOT);
      if (!ref.matches("[A-Z0-9/_-]+")) throw ApiException.validation("referenceNo");
    }
    return new PaymentInput(
        Inputs.id(n, "customerId"),
        date,
        Inputs.money(n, "amount"),
        Inputs.enumeration(
            Inputs.rawString(n, "method"), "method", "BANK_TRANSFER", "CASH", "CHECK", "OTHER"),
        ref,
        Inputs.text(n, "note", false, 500),
        allocations(n, false));
  }

  static List<Allocation> allocations(JsonNode n, boolean required) {
    JsonNode values = n.get("allocations");
    if (values == null && !required) return List.of();
    if (values == null
        || !values.isArray()
        || values.size() > 100
        || (required && values.isEmpty())) throw ApiException.validation("allocations");
    var result = new ArrayList<Allocation>();
    var ids = new HashSet<Long>();
    for (JsonNode row : values) {
      Inputs.fields(row, "receivableId", "amount");
      long id = Inputs.id(row, "receivableId");
      if (!ids.add(id)) throw ApiException.validation("allocations.receivableId");
      result.add(new Allocation(id, Inputs.money(row, "amount")));
    }
    return List.copyOf(result);
  }
}
