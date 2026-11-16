package cn.course.receipts;

import static org.assertj.core.api.Assertions.*;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

class SchemaTest {
  private JdbcTemplate jdbc;

  @BeforeEach
  void migrate() {
    assertThat(System.getenv("TEST_DB_DISPOSABLE")).isEqualTo("true");
    String url = System.getenv("TEST_DB_URL");
    assertThat(url).as("Use scripts/test_mysql.py with a dedicated test database").isNotBlank();
    var ds = new DriverManagerDataSource(url, "root", "");
    Flyway.configure()
        .dataSource(ds)
        .locations("classpath:fixtures", "classpath:db/migration")
        .cleanDisabled(false)
        .load()
        .clean();
    Flyway.configure()
        .dataSource(ds)
        .locations("classpath:fixtures", "classpath:db/migration")
        .load()
        .migrate();
    jdbc = new JdbcTemplate(ds);
  }

  @Test
  void bTablesEnforceMoneyForeignKeysAndActiveReferences() {
    assertThat(
            jdbc.queryForObject(
                "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND"
                    + " table_name IN ('payment','payment_allocation','api_idempotency')",
                Integer.class))
        .isEqualTo(3);
    jdbc.update("INSERT INTO customer(id,customer_no,name) VALUES (1,'C-1','客户')");
    jdbc.update(
        "INSERT INTO payment(payment_no,customer_id,payment_date,amount,method,reference_no) VALUES"
            + " ('P-1',1,'2026-11-11',10,'CASH','R-1')");
    assertThatThrownBy(
            () ->
                jdbc.update(
                    "INSERT INTO payment(payment_no,customer_id,payment_date,amount,method) VALUES"
                        + " ('P-2',1,'2026-11-11',0,'CASH')"))
        .isInstanceOf(org.springframework.dao.DataAccessException.class);
    assertThatThrownBy(
            () ->
                jdbc.update(
                    "INSERT INTO payment(payment_no,customer_id,payment_date,amount,method) VALUES"
                        + " ('P-3',999,'2026-11-11',1,'CASH')"))
        .isInstanceOf(org.springframework.dao.DataAccessException.class);
    assertThatThrownBy(
            () ->
                jdbc.update(
                    "INSERT INTO"
                        + " payment(payment_no,customer_id,payment_date,amount,method,reference_no)"
                        + " VALUES ('P-4',1,'2026-11-11',10,'CASH','R-1')"))
        .isInstanceOf(org.springframework.dao.DuplicateKeyException.class);
    assertThatThrownBy(() -> jdbc.update("UPDATE payment SET status='VOID' WHERE payment_no='P-1'"))
        .isInstanceOf(org.springframework.dao.DataAccessException.class);
    jdbc.update(
        "UPDATE payment SET status='VOID',void_reason='纠错',voided_at=NOW() WHERE payment_no='P-1'");
    assertThat(
            jdbc.update(
                "INSERT INTO"
                    + " payment(payment_no,customer_id,payment_date,amount,method,reference_no)"
                    + " VALUES ('P-5',1,'2026-11-11',10,'CASH','R-1')"))
        .isEqualTo(1);
  }
}
