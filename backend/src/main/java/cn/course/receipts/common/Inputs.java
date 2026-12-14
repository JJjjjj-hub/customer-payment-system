package cn.course.receipts.common;

import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.util.MultiValueMap;

public final class Inputs {
  private Inputs() {}

  public static void fields(JsonNode node, String... allowed) {
    if (node == null || !node.isObject()) throw ApiException.validation("body");
    Set<String> names = Set.of(allowed);
    node.fieldNames()
        .forEachRemaining(
            f -> {
              if (!names.contains(f)) throw ApiException.validation(f);
            });
  }

  public static void query(MultiValueMap<String, String> query, String... allowed) {
    Set<String> names = Set.of(allowed);
    query.forEach(
        (k, v) -> {
          if (!names.contains(k) || v.size() != 1) throw ApiException.validation(k);
        });
  }

  public static String text(JsonNode node, String field, boolean required, int max) {
    JsonNode v = node.get(field);
    if (v == null || v.isNull()) {
      if (required) throw ApiException.validation(field);
      return null;
    }
    if (!v.isTextual()) throw ApiException.validation(field);
    String s = v.textValue().strip();
    if (s.isEmpty()) {
      if (required) throw ApiException.validation(field);
      return null;
    }
    if (s.codePointCount(0, s.length()) > max) throw ApiException.validation(field);
    return s;
  }

  public static String rawString(JsonNode node, String field) {
    JsonNode v = node.get(field);
    if (v == null || !v.isTextual()) throw ApiException.validation(field);
    return v.textValue();
  }

  public static long id(String s, String field) {
    if (s == null || !s.matches("[1-9][0-9]{0,18}")) throw ApiException.validation(field);
    try {
      return Long.parseLong(s);
    } catch (NumberFormatException ex) {
      throw ApiException.validation(field);
    }
  }

  public static long id(JsonNode n, String field) {
    return id(rawString(n, field), field);
  }

  public static BigDecimal money(JsonNode n, String field) {
    String s = rawString(n, field);
    if (!s.matches("(?:0|[1-9][0-9]{0,9})\\.[0-9]{2}")) throw ApiException.validation(field);
    BigDecimal value = new BigDecimal(s);
    if (value.signum() <= 0) throw ApiException.validation(field);
    return value;
  }

  public static LocalDate date(String s, String field) {
    if (s == null || !s.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) throw ApiException.validation(field);
    try {
      LocalDate d = LocalDate.parse(s);
      if (d.getYear() < 1000) throw ApiException.validation(field); // MySQL DATE domain
      return d;
    } catch (DateTimeParseException ex) {
      throw ApiException.validation(field);
    }
  }

  public static String enumeration(String value, String field, String... allowed) {
    if (value == null || !Set.of(allowed).contains(value)) throw ApiException.validation(field);
    return value;
  }

  public static int page(String s, String field, int fallback, int max) {
    if (s == null) return fallback;
    if (!s.matches("[1-9][0-9]{0,9}")) throw ApiException.validation(field);
    try {
      int n = Integer.parseInt(s);
      if (n > max) throw ApiException.validation(field);
      return n;
    } catch (NumberFormatException ex) {
      throw ApiException.validation(field);
    }
  }

  public static String amount(BigDecimal n) {
    return n.setScale(2, java.math.RoundingMode.UNNECESSARY).toPlainString();
  }

  public static String timestamp(java.time.LocalDateTime t) {
    return t == null
        ? null
        : t.withNano(0)
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss"))
            + "+08:00";
  }

  public static void nonnegative(BigDecimal n) {
    if (n.signum() < 0) throw ApiException.consistency();
  }
}
