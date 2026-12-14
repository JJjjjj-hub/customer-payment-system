package cn.course.receipts.common;

import java.util.Map;
import org.slf4j.*;
import org.springframework.dao.*;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
public class ApiErrors {
  private static final Logger LOG = LoggerFactory.getLogger(ApiErrors.class);

  @ExceptionHandler(ApiException.class)
  ResponseEntity<?> api(ApiException ex) {
    return ResponseEntity.status(ex.status())
        .body(
            Api.envelope(
                ex.code(),
                ex.getMessage(),
                ex.field() == null ? null : Map.of("field", ex.field())));
  }

  @ExceptionHandler(HttpMessageNotReadableException.class)
  ResponseEntity<?> json(Exception ex) {
    return api(ApiException.validation("body"));
  }

  @ExceptionHandler(PessimisticLockingFailureException.class)
  ResponseEntity<?> locking(Exception ex) {
    return api(new ApiException(503, "RETRYABLE_CONFLICT", "事务锁冲突，请使用原幂等键重试"));
  }

  @ExceptionHandler(DuplicateKeyException.class)
  ResponseEntity<?> duplicate(Exception ex) {
    return api(ApiException.conflict("DUPLICATE_BUSINESS_NO", "业务编号或有效流水号重复"));
  }

  @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
  ResponseEntity<?> method(Exception ex) {
    return ResponseEntity.status(405).body(Api.envelope("METHOD_NOT_ALLOWED", "该接口不支持此方法", null));
  }

  @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
  ResponseEntity<?> media(Exception ex) {
    return ResponseEntity.status(415)
        .body(Api.envelope("UNSUPPORTED_MEDIA_TYPE", "请使用 application/json", null));
  }

  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<?> notFound(Exception ex) {
    return api(ApiException.missing());
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<?> unexpected(Exception ex) {
    LOG.error("Unhandled API failure", ex);
    return api(new ApiException(500, "INTERNAL_ERROR", "服务处理失败"));
  }
}
