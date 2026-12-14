package cn.course.receipts.common;

import java.util.LinkedHashMap;
import java.util.Map;

public final class Api {
  private Api() {}

  public static Map<String, Object> envelope(String code, String message, Object data) {
    var result = new LinkedHashMap<String, Object>();
    result.put("code", code);
    result.put("message", message);
    result.put("data", data);
    return result;
  }

  public static Map<String, Object> ok(Object data) {
    return envelope("OK", "success", data);
  }
}
