# 客户回款数据库系统 成员 B 向成员 A 开发交接

> **2026-11-16 分支交付更新：** 用户已授权先提交并推送 `feature/payment-allocation`，供 A 拉取继续开发；这不表示最终业务验收完成。下文早期“未提交/待验收后提交”属于开发阶段记录。本次不合并 main。

交接日期：2026-11-12。项目技术栈：Java 17 / Spring Boot 3.5.7 / Maven / MySQL 8.0.16+。

**B 的回款、核销、作废、查询统计后端已经实现，公共工程和测试环境也已建立。A 请直接在现有 `backend/` 工程中继续客户、合同、应收款模块，复用已完成内容。** 当前完成的是 B 独立后端，尚未完成用户最终验收、A 真实模块与前端联调。

本文用于说明实际交付状态；完整字段、主外键、DTO、状态、错误码和业务规则，以[数据库与接口开发公约 v1.0](数据库与接口开发公约.md)为准。早期[成员 A 任务书](成员A任务.md)、成员 B 任务书和报告初稿若与公约冲突，使用公约中的定义。

## 一 代码交付状态

| 项目 | 当前状态 |
| --- | --- |
| GitHub 仓库 | https://github.com/JJjjjj-hub/customer-payment-system |
| 本地开发分支 | `feature/payment-allocation` |
| 当前 HEAD 基线 | `74ed6d258f84a023bce54cc4b906447bf436aeb7` |
| 本轮代码 | 已写入本地工作区，未暂存、未提交、未推送 |
| 提交约定 | 等 B 本人明确验收后，才允许本地提交；不合并 main |

**仅克隆 GitHub 仓库或切换到上述分支，并不意味着能取得本轮未提交代码。** A 开始前应确认已经收到包含 `backend/`、本交接文档及报告材料的完整文件副本；也可等 B 验收并实际交付代码分支后再取用。本文不表示代码已经上传，不授权代替 B 提交或合并。

转交工作文件时不需要复制 `.git/`、`backend/target/`、本机工具缓存或数据库密码。保留当前工程相对目录，便于文档链接和测试脚本工作。

## 二 已完成内容 A 可直接复用

### 1 工程与公共设施

已建立一个 Maven 工程和一个 Spring Boot 入口，使用 Spring JDBC 和 Flyway。A 无需重新初始化另一套项目或另建启动类。

| 已有文件或类 | 已实现内容 | A 的使用方式 |
| --- | --- | --- |
| `backend/pom.xml` | Java 17、Spring Boot、Web/JDBC、MySQL、Flyway、测试依赖与打包 | 继续扩展现有构建，避免更换持久化方案造成两套实现 |
| `ReceiptsApplication` | Spring Boot 入口，根包 `cn.course.receipts` | A 模块放在同一根包下自动扫描 |
| `application.yml` | 环境变量数据库配置、会话 +08:00、Flyway 禁止 clean、错误信息限制 | 保留配置，按本机环境提供连接信息 |
| `common.Api` | 字符串 code 的成功和失败包络 | 成功使用 `Api.ok(data)` |
| `common.ApiException` / `ApiErrors` | 业务异常、400/404/409/503 等 HTTP 映射、统一错误包络 | A 使用相同异常约定；需要新校验时扩展公共实现 |
| `common.Inputs` | JSON/查询字段白名单、ID、金额、日期、文本、枚举和分页校验、输出格式化 | 可直接调用；A 特有的 version、邮箱、电话和业务编号等校验仍需补充 |
| `common.CommonConfiguration` | 上海业务 Clock，JSON 重复属性和尾随内容拒绝 | 注入现有 Clock，不另建不同时区的时间配置 |
| `common.CustomerWriteLock` | 已开启写事务内锁客户行，不存在返回 404 | A 的相关写入必须调用同一个锁方法 |
| `common.ReceivableBalanceQuery` | 有效核销聚合 SQL、单应收未收余额查询和负余额检查 | 复用 `EFFECTIVE_ALLOCATION` 与 `outstanding(long)` 的口径 |

这些是 B 已提供的公共基础，仍需 A 在自己的接口中接入。**已有工具类不等于 A 的 DTO、业务校验和 version 防覆盖已实现。**

### 2 B 的三张正式表

已完成 `backend/src/main/resources/db/migration/V2__payment_tables.sql`，结构与公约一致：

| 表 | 已完成的设计与约束 |
| --- | --- |
| `payment` | 客户外键、回款编号唯一、正金额/方式/状态 CHECK、作废原因与时间约束、ACTIVE 流水号生成列唯一索引 |
| `payment_allocation` | 回款与应收外键、正金额约束、必要索引；允许同一回款分多次核销同一应收 |
| `api_idempotency` | 全局 UUID 请求键、方法/路径/摘要、响应状态与完整 JSON 成功快照 |

A 不需要重写这三张表；按公约补齐自己的正式 V1，并保持 V1 → V2 的迁移顺序。

### 3 B 的八个业务接口

| 方法 | 路径 | 已实现行为 |
| --- | --- | --- |
| GET | `/api/payments` | 按客户、到账起止日期、方式、状态、编号或流水号关键词组合筛选；分页；到账日期和 ID 倒序 |
| POST | `/api/payments` | 登记回款，允许暂不核销或同时核销到 0..100 笔应收；201 |
| GET | `/api/payments/{id}` | 当前回款详情、历史核销行、有效核销和未分配金额 |
| POST | `/api/payments/{id}/allocations` | 追加 1..100 行核销，不覆盖已有明细；200 |
| POST | `/api/payments/{id}/void` | 整笔作废，保留金额、流水号、备注、历史核销和作废审计；200 |
| GET | `/api/reports/summary` | 当前系统合同、应收、到账、核销、未收、未分配、逾期汇总 |
| GET | `/api/reports/customers/{customerId}` | 当前客户汇总，附客户 ID 和名称 |
| GET | `/api/reports/payments/daily` | 当前 ACTIVE 回款的到账日趋势，两端包含、最多 366 天、无到账日补零 |

三个写接口都已要求 `Idempotency-Key: UUID v4`。B 未提供回款 PUT/PATCH/DELETE；登记错误按“整笔作废后重新登记”处理。A 和前端请直接调用现有接口，不再实现第二套核销或报表服务。

### 4 财务保护和统计口径

- 创建回款要求客户 ACTIVE；已有有效回款的追加核销和作废允许客户已停用。
- 核销在锁内校验同客户归属、目标合同 ACTIVE、本次总额不超过回款未分配额、每行不超过应收剩余余额；单请求重复应收 ID 拒绝。
- `IdempotentWrites` 在同一 READ_COMMITTED 写事务中占用幂等键、执行业务并保存完整响应。失败全部回滚；重复键事务退出后，另开只读事务比较方法、路径、规范 JSON SHA-256 并重放原响应。
- 锁超时返回 503 RETRYABLE_CONFLICT；同键异请求或异路径返回 409 IDEMPOTENCY_CONFLICT。
- 作废不删除核销历史；有效核销和报表只统计 ACTIVE 回款。VOID 回款详情的 allocatedAmount/unallocatedAmount 均为 `"0.00"`。
- 列表、详情和报表有一致性读事务；报表金额分别用 SQL DECIMAL 聚合，避免多表展开重复累计。负余额报一致性错误，不截断为零。

## 三 A 接续开发的目录与任务

建议继续使用以下结构；其中 customer/contract/receivable 为 A 待新增模块：

```text
backend/
  pom.xml
  src/main/java/cn/course/receipts/
    ReceiptsApplication.java    已有统一入口
    common/                     已有公共设施 共同维护
    payment/                    B 已完成
    report/                     B 已完成
    customer/                   A 待开发
    contract/                   A 待开发
    receivable/                 A 待开发
  src/main/resources/db/migration/
    V1__core_tables.sql         A 待提供的正式迁移
    V2__payment_tables.sql      B 已完成
  src/test/                    已有 B 集成测试及临时 A 夹具
  scripts/test_mysql.py         已有隔离测试和演示脚本
```

| 优先级 | A 需要继续完成 | 完成标准 |
| --- | --- | --- |
| 1 | 正式 V1 迁移和测试配置衔接 | customer/contract/receivable 按公约建表，空库 V1+V2 可执行，无重复版本 |
| 2 | 客户模块 | 新增、详情、列表、编辑、启停；字段校验、状态限制、version 防覆盖 |
| 3 | 合同模块 | 新增、详情、列表、编辑、取消；客户归属不可改；应收合计不超合同；仅无应收合同可取消 |
| 4 | 应收款模块 | 新增、详情、列表、编辑；客户/合同有效性、合同金额上限、有效余额/状态/逾期派生、历史保护 |
| 5 | A 自身自动测试及真实 A/B 并发联调 | 验证 A version、客户锁、金额约束和核销历史保护；原 B 测试继续通过 |
| 6 | 系统交付材料 | 补充 A 报告章节、最终 ER 图、数据字典、前端联调、截图和备份恢复证据 |

A 的 API 以公约 7.2–7.4 为准，涉及 `/api/customers`、`/api/contracts`、`/api/receivables` 及各自详情、编辑与状态路由。不要继续采用早期稿中的数字 `code: 0`、数字金额/ID 或应收入库 status。

## 四 接入时必须保持的共同规则

### 1 客户锁与 version

客户创建以外，A 对客户、合同、应收的业务写入都必须：

1. 开启 `@Transactional(isolation = Isolation.READ_COMMITTED, rollbackFor = Exception.class)` 写事务。
2. 若目标是已有合同或应收，可以先查询不可变客户归属来定位客户；此时不能提前读余额或更新业务字段。
3. 调用 `CustomerWriteLock.lock(customerId)`，然后重新读取状态、版本和金额；进一步子表锁按合同 ID 升序 → 应收 ID 升序 → 回款 ID 升序。
4. 在客户锁内完成业务检查和写入。不得绕过锁直接修改状态、合同金额或应收金额。
5. A 的编辑/状态操作使用请求 version 做比较更新，成功加 1；过期返回 409 STALE_VERSION。B 核销和作废不修改 A 的 version。

B 已通过模拟 A 写事务验证共同锁的互斥效果，**A 的实际 Service 和 version 更新尚未编写或验证**，必须补真实接口联调测试。无需把 A 的写入强行接入 B 专用 `IdempotentWrites`；公约 v1.0 仅要求三个 B 写接口使用幂等头。

### 2 应收余额与历史保护

```text
receivedAmount = 关联 ACTIVE 回款的核销金额合计
outstandingAmount = receivable.amount - receivedAmount
status = 余额为 0 时 PAID；有有效核销且余额大于 0 时 PARTIAL；否则 UNPAID
overdue = outstandingAmount > 0 且 dueDate < 上海当天
```

A 的列表/详情必须按以上公式返回，status 和 overdue 独立，部分收款也可以逾期。客户停用不隐藏历史，不禁止查看欠款。

`ReceivableBalanceQuery.EFFECTIVE_ALLOCATION` 可关联到 A 的列表查询，`outstanding(id)` 可查询单条余额；它尚未提供 A 的 DTO 和完整筛选功能，需要 A 完成这些部分。

**历史保护判断与有效余额判断不同：** 只要 `payment_allocation` 存在任何关联行，即使回款已 VOID，也不能修改该应收 amount/dueDate，只可按公约编辑说明并校验原金额/日期。不能用“当前有效核销为零”推断可以改历史字段。

### 3 JSON 与时间

统一 `Api.ok(data)`，code 为字符串；ID 为无前导零正十进制字符串；金额为两位小数字符串，Java 使用 BigDecimal；version/page/size/total 为 JSON 整数。未知字段和查询参数拒绝，禁止静默截断和金额舍入。

注入现有上海 Clock；DATETIME 使用 LocalDateTime，响应时间戳带 `+08:00`。保留 JDBC 会话固定 +08:00 的配置，不依赖开发者电脑默认时区。

## 五 正式 V1 与测试夹具的衔接

当前 `src/test/resources/fixtures/V1__a_tables.sql` 是从公约提取的 A 三表 DDL，**仅供 B 独立测试，不能视为 A 正式交付已经完成**。它与待新增的正式 `V1__core_tables.sql` 都是版本 1，不能同时被 Flyway 扫描。

A 接入正式 V1 时，请在同一批改动中完成：

- 按公约将三表 DDL 落到 `src/main/resources/db/migration/V1__core_tables.sql`；可复用夹具中已经核对的结构，无需重新设计字段。
- 将 `BIntegrationTest.properties()` 的 `spring.flyway.locations` 改为仅扫描 `classpath:db/migration`。
- 将 `SchemaTest` 中 clean 与 migrate 两处 locations 同步改为仅扫描正式迁移目录。clean 仍只允许在脚本创建的临时库执行。
- 调整 `scripts/test_mysql.py` 演示模式的 `SPRING_FLYWAY_LOCATIONS`，移除 filesystem fixtures，只保留正式迁移和测试 demo seed。
- 移除或停止使用旧 V1 夹具，避免双版本；保留 `src/test/resources/demo/R__demo_seed.sql` 作为显式启用的临时演示数据，不加入正式迁移目录。
- 用新的空数据库执行正式 V1+V2 及全套测试。已经执行过旧测试 V1 的库不要直接换迁移文件，应重建隔离测试库。

当前正式资源只有 B 的 V2，直接使用正式 JAR 启动空库会缺少父表；在 A 补齐正式 V1 前，使用下节隔离演示即可运行 B。工程不使用自动建表覆盖迁移，也不自动 baseline 现有数据库。

## 六 如何复现和运行

需要 JDK 17、Maven 3.9+、Python 3、本地 MySQL 的 mysqld/mysql/mysqladmin。以下命令在项目根目录执行；路径按 A 自己的安装位置设置，不能照搬 B 的 macOS 缓存路径。

```bash
# JAVA_HOME 指向自己的 JDK 17。
# MAVEN_BIN 指向 mvn；mvn 已在 PATH 时可省略。
# MYSQL_BIN 指向 MySQL 的 bin 目录；脚本默认 /usr/local/mysql/bin。
python3 backend/scripts/test_mysql.py -- clean verify
python3 backend/scripts/test_mysql.py -- clean verify -Duser.timezone=America/New_York
```

脚本创建随机本地端口的临时 MySQL，结束关闭清理；测试会清理测试数据，只能使用这种隔离环境，不能手工把 TEST_DB_URL 指向真实业务库。当前脚本按 B 的 macOS 环境实测，其他平台需核对可执行文件名称和路径；无 Docker 自动配置。

启动 B 的独立演示：

```bash
python3 backend/scripts/test_mysql.py --demo --port 18080
```

访问 `http://127.0.0.1:18080`，预置客户 ID 1、合同 15000、应收 ID 1/2 金额 10000/5000；仅监听本机，Ctrl+C 后数据清除。2026-11-16新增七页前端，可按[前端说明](../frontend/README.md)运行；curl/Postman完整命令见[成员 B 验收指南](../课程报告材料/成员B阶段材料/成员B验收指南.md)。

补齐正式 V1 后，使用 DB_URL、DB_USERNAME、DB_PASSWORD 配置自己的数据库，执行构建并运行生成的 JAR；具体配置见[后端 README](../backend/README.md)。密码不写入仓库。Flyway 默认开启且禁止 clean；迁移与 DML 账号分离时先执行迁移，再由应用关闭启动迁移。

## 七 已验证结果与尚未覆盖的范围

最近开发记录中的环境为 JDK 17.0.21、Maven 3.9.11、Spring Boot 3.5.7、MySQL 8.4.7。已有 **20 项自动测试通过，0 失败、0 错误、0 跳过，并完成可执行 JAR 构建**。本交接整理未修改后端实现，也未重新执行测试；结果对应已归档工作区源码摘要。

覆盖数据库约束、严格输入、正常与超额核销、跨客户拒绝、作废恢复、幂等重放与冲突、同键并发、余额竞争、作废竞争、锁超时、响应落库故障完整回滚、查询统计及跨 JVM 时区、大 ID/大金额精度。

另有真实 Tomcat/HTTP 基准演示记录：

| 指标 | 回款前 | 回款 5000 核销 4500 后 | 作废后 |
| --- | --- | --- | --- |
| 应收总额 | 15000.00 | 15000.00 | 15000.00 |
| 有效到账 | 0.00 | 5000.00 | 0.00 |
| 有效核销 | 0.00 | 4500.00 | 0.00 |
| 未收应收 | 15000.00 | 10500.00 | 15000.00 |
| 未分配回款 | 0.00 | 500.00 | 0.00 |

同键重试返回原响应，作废后两条核销历史保留。多数自动接口测试使用 Spring MVC MockMvc 加真实 MySQL；上述 HTTP 演示实际启动了 Tomcat，两者已在记录中区分。

**尚未完成：** A 三模块与正式迁移、A version 真实测试、双方真实并发联调、A/B全系统端到端验收、备份恢复和最终报告签名信息。Flyway 11.7.2 对 MySQL 8.4 有超出其已测试版本的提示，已有实测通过；A 合库时仍需从空库复核。

## 八 报告与证据可直接沿用

| 文件 | 用途 |
| --- | --- |
| [开发公约](数据库与接口开发公约.md) | 统一业务、字段、DDL、接口、事务和错误码基线 |
| [B 开发与测试记录](../课程报告材料/成员B阶段材料/成员B开发与测试记录.md) | 阶段成果、20 项测试说明、缺陷修复及证据索引 |
| [B 报告补充 Markdown](../课程报告材料/成员B阶段材料/成员B报告补充.md) / [Word](../课程报告材料/成员B阶段材料/成员B报告补充.docx) | B 的详细设计、测试分析和结果表，可用于最终报告整合 |
| [事务流程图](../课程报告材料/成员B阶段材料/图稿/回款事务流程.html) | 已有图稿，另有 JSON 源、PNG 和检查凭证 |
| [HTTP 实测响应](../课程报告材料/成员B阶段材料/HTTP演示实测.json) | 基准场景实际请求和响应 |
| [测试结果](../课程报告材料/成员B阶段材料/测试证据/自动测试结果.json) | 测试数量、环境和结果摘要 |
| [源码摘要](../课程报告材料/成员B阶段材料/测试证据/源码摘要.json) | 对应未提交代码的 SHA-256，校对文件交接是否完整 |
| [总体报告目录](../课程报告材料/README.md) | 原报告初稿、关系模式、测试表及待补材料索引 |

A 可直接引用 B 已完成的设计和真实证据，继续补自己的章节及最终全系统证据；不用重做 B 的表、接口、事务流程图和已有测试报告。总体报告初稿仍有设计性和早期表述，整合时按公约及最终实际实现修订，不能整体宣称系统已完成。

## 九 建议 A 的第一批交付

- [ ] 确认收到完整本地代码，而不只是本交接文档或仓库链接。
- [ ] 阅读公约并运行一次 B 隔离测试，建立自己的可运行基线。
- [ ] 在原 `backend/` 补齐正式 V1，同步调整测试/演示迁移位置。
- [ ] 在同一工程实现客户模块，接入已有公共校验、包络、客户锁及 version 检查。
- [ ] 继续合同和应收模块，并让全部 B 回归保持通过。
- [ ] 用真实 A API 建立客户/合同/应收，再调用现有 B API 完成回款—核销—作废—余额恢复闭环。

本交接不执行暂存、提交、推送或合并；后续按双方已确认的开发流程与验收约定交付代码。

## 十 前端与接口交付更新（2026-11-16）

现在已有完整七页 React / TypeScript / Fluent UI 浅色前端：资金总览、客户、合同、应收、回款、统计、接口测试。回款和统计真实调用现有 B 接口，客户/合同/应收仅完整界面预览并禁用提交，不能据此宣称 A 接口完成。

- **接口交付单独转发：** [成员B接口交付与对接文档](成员B接口交付与对接文档.md)。包含8端点、请求响应、字段限制、错误码、幂等、curl与验收路径，以当前代码和公约为准。
- **代码运行和接入：** [前端README](../frontend/README.md)。A无需重写B页面；在 `frontend/src/pages/Pending.tsx` 的布局基础上接入真实CRUD，补充DTO、服务白名单、版本冲突和状态动作。
- **新增报告材料：** [前端开发与验收记录](../课程报告材料/前端阶段材料/前端开发与验收记录.md)，另含真实截图和测试证据。
- **共同验证：** 接好A正式V1与API后，从真实A页面创建客户/合同/应收，完成B登记—核销—作废闭环，原B测试保持通过，再补全系统报告。

本轮新增前端与接口文档仍未用户验收、未暂存、未提交、未推送。不要只转发GitHub链接而遗漏本地未提交代码。
