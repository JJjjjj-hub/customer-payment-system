package cn.course.receipts.common;

public class ApiException extends RuntimeException {
  private final int status;
  private final String code;
  private final String field;

  public ApiException(int status, String code, String message) {
    this(status, code, message, null);
  }

  public ApiException(int status, String code, String message, String field) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }

  public int status() {
    return status;
  }

  public String code() {
    return code;
  }

  public String field() {
    return field;
  }

  public static ApiException validation(String field) {
    return new ApiException(400, "VALIDATION_ERROR", "请求字段不符合开发公约", field);
  }

  public static ApiException missing() {
    return new ApiException(404, "RESOURCE_NOT_FOUND", "资源不存在");
  }

  public static ApiException conflict(String code, String message) {
    return new ApiException(409, code, message);
  }

  public static ApiException consistency() {
    return new ApiException(500, "DATA_INTEGRITY_ERROR", "数据一致性异常，请检查业务记录");
  }
}
