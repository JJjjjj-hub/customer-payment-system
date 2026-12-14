# 客户回款数据库系统后端

工程包含客户、合同、应收、回款、核销、作废和统计模块。接口遵循[开发公约 v1.0](../任务规划/数据库与接口开发公约.md)。Windows 的环境设置和启动步骤见[项目说明](../README.md)。

## 环境与测试

需要 JDK 17、Maven 3.9+、Python 3，以及本地 MySQL 的 mysqld/mysql/mysqladmin 可执行文件。本机工具链已经独立放入用户缓存，无需改动系统 Java 配置。

在仓库根目录运行：

```bash
export JAVA_HOME="$HOME/.cache/customer-payment-tools/amazon-corretto-17.jdk/Contents/Home"
export MAVEN_BIN="$HOME/.cache/customer-payment-tools/apache-maven-3.9.11/bin/mvn"
export MYSQL_BIN="/usr/local/mysql/bin"
python3 backend/scripts/test_mysql.py -- clean verify
```

其他电脑将路径替换为自己的安装位置；Maven 已在 PATH 时可不设置 MAVEN_BIN。脚本启动一个 loopback 随机端口的临时 MySQL，测试结束关闭并删除数据，不连接现有数据库。测试必须有脚本设置的 `TEST_DB_DISPOSABLE=true`，禁止把 TEST_DB_URL 指向真实数据库。输出 JAR 位于 `backend/target/`，不纳入版本库。

额外时区回归：

```bash
python3 backend/scripts/test_mysql.py -- clean verify -Duser.timezone=America/New_York
```

测试使用真实 MySQL 和 Spring MVC 完整调用链；MockMvc 不启动 HTTP 端口。另有真实 Tomcat/HTTP 冒烟结果保存在报告材料中。并发测试使用两线程屏障，分别竞争幂等键、应收余额、回款余额，以及模拟 A 写入与 B 核销。超时故障和响应快照落库故障均验证事务回滚。

## 独立演示和人工验收

```bash
python3 backend/scripts/test_mysql.py --demo --port 18080
```

启动 `http://127.0.0.1:18080`，仅监听本机。数据库是临时实例，Ctrl+C 后关闭并清空。演示模式采用正式迁移，并加载独立的演示数据 C-001/CT-001 和两笔 10000、5000 应收。可从[前端](../frontend/README.md)直接操作各模块。

## 正式迁移

Flyway 从同一个迁移目录按顺序执行 `V1__core_tables.sql`、`V2__payment_tables.sql`。正式 JAR 可直接对空数据库初始化。已有非 Flyway 管理的数据库需另行制定迁移流程。

配置通过环境变量传入：

```bash
export DB_URL='jdbc:mysql://127.0.0.1:3306/customer_receivables?connectionTimeZone=%2B08:00&forceConnectionTimeZoneToSession=true'
export DB_USERNAME='receipts_app'
# 在本地安全设置 DB_PASSWORD；不要写入仓库。
java -jar backend/target/customer-payment-system-0.1.0-SNAPSHOT.jar
```

Flyway 默认开启且禁止 clean；受控课程联调可使用迁移账号，分离权限时先由迁移进程执行 V1/V2，再用仅 DML 的账号设置 `SPRING_FLYWAY_ENABLED=false` 启动服务。不要使用 root 作为正式应用账号。未加入登录权限，仅适用于公约规定的本地课程演示。

## 接口与事务

`/api/customers`、`/api/contracts`、`/api/receivables` 支持分页、筛选、详情、创建和编辑。客户另有启停操作，合同另有取消操作。字段、状态和错误码见开发公约第 7.2–7.4 节。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | /api/payments | 组合筛选、分页，到账日期和 ID 倒序 |
| POST | /api/payments | 回款登记，可携带 0..100 行核销 |
| GET | /api/payments/{id} | 当前详情和全部历史核销行 |
| POST | /api/payments/{id}/allocations | 追加 1..100 行核销 |
| POST | /api/payments/{id}/void | 整笔作废，保留原值和核销历史 |
| GET | /api/reports/summary | 当前系统快照 |
| GET | /api/reports/customers/{customerId} | 当前客户快照 |
| GET | /api/reports/payments/daily | 有效到账趋势，含两端、最多 366 天、补零 |

三个写接口都必须使用 UUID v4 的 Idempotency-Key。ID 是正整数字符串，金额是两位小数字符串。字段、错误码及过滤参数完整定义以公约为准，不提供 PUT/PATCH/DELETE 回款操作。

`IdempotentWrites` 用 REQUIRES_NEW/READ_COMMITTED 的 TransactionTemplate 包住幂等行、业务和完整响应；所有异常退出会整体回滚。`PaymentService` 标记 MANDATORY/READ_COMMITTED/rollbackFor=Exception，只能从该写事务调用。重复幂等键异常先退出失败事务，随后用独立只读事务比较方法、路径和规范 JSON SHA-256，重放原状态码和响应对象。

锁顺序是占用幂等键 → CustomerWriteLock → 合同 ID 升序 → 应收 ID 升序 → 回款 ID。A 必须接入同一个 CustomerWriteLock；B 不更新 A 的字段或 version。ReceivableBalanceQuery 是共同余额 SQL 入口，只统计 ACTIVE 回款核销。

详情、列表、报表使用只读 REPEATABLE_READ；写事务内生成详情时加入原 READ_COMMITTED 事务。报表各金额分别 SQL 聚合，避免多表展开重复统计。DATETIME 用 LocalDateTime 读取并按 +08:00 输出，业务 Clock 使用 Asia/Shanghai，JDBC 会话固定 +08:00，无需 MySQL 命名时区表。

成员 A 的集成测试覆盖过期版本、合同金额上限、取消条件、应收历史保护、作废后余额恢复，以及与成员 B 回款操作争用同一客户锁的场景。
