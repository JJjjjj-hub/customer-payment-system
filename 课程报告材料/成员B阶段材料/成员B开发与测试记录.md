# 成员 B 分阶段开发与测试记录

执行日期：2026-11-12。依据：开发公约 v1.0。代码基线为 `74ed6d258f84a023bce54cc4b906447bf436aeb7`，工作分支 `feature/payment-allocation`；本轮开发文件尚未提交，用户验收前不执行 git add/commit/push，不合并 main。

## 阶段结果

| 阶段 | 实现与验证 | 状态 |
| --- | --- | --- |
| 1 数据库 | B 的 V2 三表、A 三表测试夹具、隔离 MySQL 执行脚本；CHECK/FK/流水号与作废约束验证 | 完成 |
| 2 财务写入 | 登记、追加核销、作废、客户锁、原子写入、落库幂等与独立事务重放 | 完成 |
| 3 查询统计 | 详情、分页与组合过滤、系统/客户快照、逐日补零 | 完成 |
| 4 质量检查 | 真实 MySQL 并发、锁超时、响应写入故障、跨 JVM 时区、完整构建、HTTP 冒烟 | 完成 |
| 5 材料与验收 | 运行指南、人工验收、Markdown/Word 报告补充、图稿及证据归档 | 已整理，用户验收待进行 |

A 的正式代码、前端、完整端到端联调与备份恢复尚未完成，不计入本轮通过范围。

## 环境与复现

Corretto JDK 17.0.21、Maven 3.9.11、Spring Boot 3.5.7、MySQL 8.4.7，macOS arm64。构建依赖使用 Spring Boot 的版本管理；Flyway 11.7.2 在 MySQL 8.4 上有超出其已测试版本的提示，本轮六表迁移和业务测试实测均通过，最终合库仍需双方执行迁移核验。

```bash
export JAVA_HOME="$HOME/.cache/customer-payment-tools/amazon-corretto-17.jdk/Contents/Home"
export MAVEN_BIN="$HOME/.cache/customer-payment-tools/apache-maven-3.9.11/bin/mvn"
python3 backend/scripts/test_mysql.py -- clean verify -Duser.timezone=America/New_York
```

执行结果：20 项测试，0 失败、0 错误、0 跳过，BUILD SUCCESS，生成可执行 JAR。临时 MySQL 用随机本地端口和临时目录，退出自动清理。TEST_DB_DISPOSABLE 校验避免无意在常规数据库上运行清库测试。测试请求经过 Spring MVC、JSON、Service、实际 MySQL；未 mock 财务 Repository。

## 自动测试清单

| 测试方法 | 检查行为 | 结果 |
| --- | --- | --- |
| bTablesEnforceMoneyForeignKeysAndActiveReferences | 三张 B 表、金额正值、FK、ACTIVE 流水号唯一、作废审计和释放流水号 | 通过 |
| manualFixtureAppendVoidAndReplayPreserveHistory | 基准分配、追加同一应收、作废、原快照重放、历史保留 | 通过 |
| businessFailuresRollbackBusinessAndIdempotencyRows | 超回款、超应收、跨客户、缺资源、幂等冲突、重复流水号及无残留 | 通过 |
| strictJsonValidationAndKeyRules | 定点字符串金额、ID 范围、未知字段、重复行、日期、幂等头 | 通过 |
| inactiveCustomerAndCancelledContractRules | 停用客户拒绝新建但允许追加；取消合同不可核销 | 通过 |
| summaryDailyAndVoidUseIndependentCurrentEffectiveTotals | 独立汇总、逾期边界、趋势补零、作废恢复 | 通过 |
| paymentListFiltersPaginationDetailAndLiteralLike | 排序、空页保留总数、AND 筛选、LIKE 字面匹配和详情 | 通过 |
| queryValidationEmptyReportsAndMissingResources | 未知/重复查询参数、区间、空统计、404、366 天 | 通过 |
| canonicalObjectKeysReplayButArrayOrderAndRouteRemainSignificant | 对象键顺序等价、数组顺序和路由差异冲突、UUID 大小写规范化 | 通过 |
| concurrentSameKeyCreatesExactlyOnePaymentAndReplaysBothResponses | 同键双线程仅一笔回款、一条核销、一条幂等记录 | 通过 |
| concurrentAllocationsNeverOverpayReceivableOrPayment | 双回款竞争应收、同回款竞争余额，一成一败且无超收 | 通过 |
| simulatedAAmountWriteAndBAllocationShareCustomerLock | 模拟 A 金额写入与 B 核销竞争同一客户锁 | 通过，A 真实代码待联调 |
| lockTimeoutRollsBackKeyAndSameKeyRetrySucceeds | 真锁等待超时返回 503、键回滚、释放锁后同键成功 | 通过 |
| failureAfterBusinessInsertRollsBackPaymentAllocationsAndKey | 测试触发器在成功快照写入处注入故障，整笔业务回滚 | 通过 |
| strictNestedNullLengthsEnumsAndHistoricalReadProtection | 嵌套字段、长度、非 ASCII 流水号、null、重复 JSON 属性、禁编辑/删除 | 通过 |
| sameFailedKeyCanBeCorrectedAndBatchLimitIsEnforced | 失败键可再次使用，101 行核销拒绝 | 通过 |
| appendAndVoidRacePreservesHistoryAndRestoresBalances | 追加与作废并发，最终 VOID、历史一致、余额恢复 | 通过 |
| voidPaymentIsRejectedBeforeInspectingNewTargets | 已 VOID 的追加操作固定先返回 PAYMENT_VOID | 通过 |
| outputKeepsLargeIdsAndMoneyExactBeyondBrowserIntegerRange | 9007199254740993 仍为字符串，汇总 19999999999.98 无精度损失 | 通过 |
| severalPaymentsCanSettleOneReceivableExactly | 6000+4000 结清 10000，应收再次核销被拒绝 | 通过 |

## 测试先行与修复记录

1. 阶段 1：移除 V2 后运行 clean test，确认为应有 3 张 B 表、实际 0 张；恢复公约迁移后通过。clean 避免旧 target 资源影响红灯结果。
2. 阶段 2：先加入四组写接口测试，接口缺失时返回 404；实现后四组通过。
3. 阶段 3：先加入三组查询测试，GET 回款返回 405、报表返回 404；实现后累计七组通过。
4. 阶段 4：边界测试发现德语 ß 被转大写为 SS 后误通过 ASCII 流水号检查，修复为先检验原字符，再转大写；回归通过。
5. 复核：新增 VOID 回款携带不存在应收的用例，原返回 404；调整锁内状态检查顺序为先拒绝 VOID，再检查目标，返回 409 PAYMENT_VOID，且保持子表加锁顺序。
6. 隔离环境首次连接因未加载 MySQL 命名时区表失败，JDBC 与会话改用等效固定 +08:00；应用 Clock 仍为 Asia/Shanghai。DATETIME 用 LocalDateTime，纽约 JVM 回归验证通过。

故障注入测试会有预期的 injected response failure 服务日志；其断言是返回 500 且业务与幂等记录全部回滚，并非未解决的测试失败。

## 实际 HTTP 验证

使用 `--demo --port 18080` 启动独立 Tomcat，经 Python urllib 发送真正 HTTP 请求，未使用 MockMvc 替代该次传输。实测响应见 HTTP演示实测.json：应收 15000，回款 5000，核销 4500，未收 10500，未分配 500；同键重放一致；整笔作废后未收恢复 15000、有效到账/核销均为零、两条历史明细保留。

## 证据索引与限制

- `测试证据/最终构建输出.txt`：完整 clean verify 输出，含预期故障日志及最终结果。
- `测试证据/自动测试结果.json`：Surefire 结果摘要及测试方法。
- `测试证据/测试先行失败摘录.txt`：阶段红灯与边界修复前失败。
- `测试证据/源码摘要.json`：本轮源文件 SHA-256，用于对应未提交工作区版本。
- `HTTP演示实测.json`：实际 HTTP 请求和成功响应。
- `图稿/回款事务流程.html` 与 `.json`：可浏览图和可编辑源；9/9 showcase 验证、四种桌面视口容纳检查、亮暗截图检查通过，凭证见图稿说明。

测试证明 B 的当前实现行为；没有代替 A 的 version 乐观锁、真实应收 DTO 状态、A/B 空库正式迁移验收和前端端到端验证。没有伪造页面截图或备份恢复记录。性能仅为课程小规模检查，未声明吞吐基准或生产部署能力。
