# 成员 B 接口交付与对接文档

> **2026-11-16 分支交付更新：** 用户已授权先提交并推送 `feature/payment-allocation`，供 A 拉取继续开发；这不表示最终业务验收完成。下文早期“未提交/待验收后提交”属于开发阶段记录。本次不合并 main。

> 接收人：成员 A、前端对接人员。核对日期：2026-11-16。基线：[数据库与接口开发公约 v1.0](数据库与接口开发公约.md)。本文根据当前工作区 Java 实现及前端实现整理，可独立转发；不替代公约的变更确认流程。

**B 的 8 个回款、核销、作废和统计接口已在本地实现，A 应在同一个 `backend/` 工程接续客户、合同、应收模块，复用公共设施和现有 B 接口。** 截至本日，工作区代码尚未用户最终验收、未提交、未推送；GitHub 远端不代表包含本轮新代码。完整系统、A 正式迁移、A 真实接口与双方并发联调仍待完成。

现有分支为 `feature/payment-allocation`，HEAD 基线为 `74ed6d258f84a023bce54cc4b906447bf436aeb7`，仓库为 [customer-payment-system](https://github.com/JJjjjj-hub/customer-payment-system)。交付时先确认收到完整工作文件，不能仅凭克隆仓库认定收到后端和前端。本文不授权 git add、commit、push 或合并。

配套资料：[开发交接及11月16日更新](成员B向成员A开发交接.md)、[后端启动与验证](../backend/README.md)、[前端启动与对接](../frontend/README.md)。交接初稿日期为 2026-11-12，现已有 11 月 16 日前端更新；截至本日已有连接 B 的前端，A 三页面仍待接入。若旧材料仍有“暂无前端”或公约开头“后端尚未实现”等阶段性描述，应结合当前代码和阶段证据阅读，不能据此否定现有实现或宣布全系统完成。

## 1. 环境、地址与实际交付边界

| 项目 | 约定与当前实现 |
| --- | --- |
| 技术栈 | Java 17、Spring Boot 3.5.7、Maven、Spring JDBC、Flyway、MySQL 8.0.16+ |
| 独立演示后端 | 在根目录执行 `python3 backend/scripts/test_mysql.py --demo --port 18080`；仅 loopback，地址 `http://127.0.0.1:18080`；Ctrl+C 清除临时数据库 |
| API 根路径 | `/api`，例如 `http://127.0.0.1:18080/api/payments`。18080 是脚本演示端口，正式服务端口以启动配置为准 |
| 前端 | 开发 `http://127.0.0.1:5173`，preview 默认 4173；两者 `/api` 默认代理到 `http://127.0.0.1:18080`，`API_TARGET` 可覆盖并需重启 Vite |
| 前端请求方式 | 使用同源 `/api/...`，不要在组件硬编码 18080；生产静态 dist 不提供 Vite 代理，部署需配置反向代理 |
| 请求头 | POST 使用 `Content-Type: application/json`、`Idempotency-Key: <UUID v4>`；建议 `Accept: application/json`。GET 不要求幂等头 |
| 登录权限 | 公约 V1 无账号权限，仅本地受控课程演示；没有虚构的 token、用户或审批接口 |

一套 Maven 构建、一个 `ReceiptsApplication` 入口、一个数据库。正式 main 资源目前只有 `V2__payment_tables.sql`，依赖 A 的三张父表，不能将“演示可运行”当作“正式 JAR 可在空库独立初始化”。完整启动、工具链与测试限制见两个 README。

## 2. 所有接口共同遵守的类型与校验

成功与错误都使用 JSON 包络，HTTP 状态保留真实含义：

```json
{"code":"OK","message":"success","data":{}}
```

```json
{"code":"VALIDATION_ERROR","message":"请求字段不符合开发公约","data":{"field":"amount"}}
```

`data` 可为对象、数组或 null；错误没有字段定位时为 null。调用方同时检查 HTTP 2xx 和 `code === "OK"`，不能把 code 当整数 0，也不能只看 HTTP 或只看 message。错误提示文本不适合作稳定逻辑分支，使用 code 和 field。

| 数据 | 精确规则 |
| --- | --- |
| ID | JSON、路径、query 中均为无前导零正十进制字符串，范围 `1..9223372036854775807`。拒绝 JSON 数字、`"01"`、`"0"`、正负号、首尾空格及越界值 |
| 金额 | 请求为两位小数字符串，`"0.01".."9999999999.99"`；拒绝数字、`"1"`、`"1.0"`、`"01.00"`、`"0.00"`、负数、科学计数、逗号与首尾空格。不舍入。响应固定两位小数，允许 `"0.00"`，汇总可超过单条上限 |
| 日期 | 严格有效的 `YYYY-MM-DD`，年份 `1000..9999`，无时区；创建回款日期不得晚于上海当天。查询可包含未来日期，列表日期区间没有 366 天限制 |
| 时间戳 | `yyyy-MM-dd'T'HH:mm:ss+08:00`，秒精度；DATETIME 按上海时间解释，Clock 为 `Asia/Shanghai`，JDBC 会话固定 `+08:00`。不要依赖电脑/JVM 默认时区 |
| 整数 | `page`、`size`、`total`、`paymentCount` 是 JSON 数字；A 的 `version` 也是整数。金额与 ID 不转 JavaScript Number；金额合计使用 BigDecimal / BigInt 分 |
| 枚举 | 精确匹配大写：方式 `BANK_TRANSFER`、`CASH`、`CHECK`、`OTHER`；回款状态 `ACTIVE`、`VOID`，不自动 trim 或转大写 |
| 可选文本 | `referenceNo`、`note` 省略/null/strip 后空串均规范化为 null；非字符串拒绝。长度按 Unicode code point 计，不静默截断 |
| 必填文本 | `reason` 必须是字符串，strip 后非空；省略/null/全空白拒绝。ID、日期、金额、枚举不按可选文本规则修剪 |
| 字段白名单 | JSON 顶层和每个核销行都拒绝未知字段；拒绝数组/标量/null 顶层；JSON 重复属性和尾随 JSON 内容被严格解析器拒绝。不要传只读 id/status/paymentNo/createdAt/version 等 |
| query 白名单 | 每个参数只能出现一次（相同值重复也拒绝），未知参数拒绝。除列表和每日趋势明确列出的参数外，其余 B 路由都不接受 query；三个 POST 也不接受 query |

JSON 解析失败（含重复属性/尾随内容/空 body）定位通常为 `data.field="body"`；业务字段白名单失败定位该字段。多个错误同时存在时，只返回本次首先触发的错误，不承诺一次列出所有字段错误。

## 3. 八个实际接口总表

| 方法 | 路径 | 成功 HTTP | 成功 data |
| --- | --- | --- | --- |
| GET | `/api/payments` | 200 | Payment 分页，无 allocations |
| POST | `/api/payments` | 201 | PaymentDetail |
| GET | `/api/payments/{id}` | 200 | PaymentDetail |
| POST | `/api/payments/{id}/allocations` | 200 | PaymentDetail |
| POST | `/api/payments/{id}/void` | 200 | PaymentDetail |
| GET | `/api/reports/summary` | 200 | 系统当前汇总 |
| GET | `/api/reports/customers/{customerId}` | 200 | 客户当前汇总 |
| GET | `/api/reports/payments/daily` | 200 | 每日有效回款数组 |

没有回款 PUT/PATCH/DELETE、单行核销撤销、退款或作废撤回接口。需要纠错时整笔作废，再登记正确回款；两个请求各自原子，不是一个跨请求事务。

## 4. 回款列表、详情与响应字段

### 4.1 GET /api/payments：全部筛选条件

所有筛选组合为 AND，固定 `payment_date DESC, id DESC`；不接受 sort/order 等自定义排序。

| query | 必选 | 规则 |
| --- | --- | --- |
| `customerId` | 否 | ID 严格格式；不存在的合法客户 ID 返回空分页，不做客户存在性 404 检查 |
| `dateFrom` | 否 | 到账日期下界，含当天；可以单独传 |
| `dateTo` | 否 | 到账日期上界，含当天；可以单独传。两者都传且 from>to 时 400，field 为 `dateFrom` |
| `method` | 否 | 四种回款方式枚举 |
| `status` | 否 | ACTIVE/VOID；省略时两类都返回，不能默认只展示 ACTIVE |
| `keyword` | 否 | strip 后至多 80 个字符，匹配回款单号或流水号的包含查询；空白等于不筛选。`%`、`_`、`!` 被转义为普通文本，使用 SQL 参数绑定；匹配大小写遵循数据库排序规则 |
| `page` | 否 | 默认 1，`1..2147483647`，正整数文本且无前导零 |
| `size` | 否 | 默认 20，`1..100`，正整数文本且无前导零 |

`?status=`、`?page=`、`?customerId=` 等显式空值不是“省略”，返回 400；前端应删除未选筛选项。分页为空或越过最后页仍 200，保留 total：

```json
{"code":"OK","message":"success","data":{"items":[],"page":1,"size":20,"total":0}}
```

### 4.2 Payment / PaymentDetail

以下字段在列表每行和详情都返回（不是由调用方填写）：

| 字段 | 类型/可空 | 含义 |
| --- | --- | --- |
| `id` | 字符串，非空 | 内部回款 ID |
| `paymentNo` | 字符串，非空 | 服务端生成 `PAY-` 加 32 位大写 UUID 十六进制；不可修改 |
| `customerId` / `customerName` | 字符串，非空 | 客户归属和查询时的当前客户名称；不是冻结的客户名称快照 |
| `paymentDate` | 日期字符串，非空 | 实际到账日 |
| `amount` | 金额字符串，非空 | 原始到账额，作废也保留 |
| `method` | 枚举字符串，非空 | 回款方式 |
| `referenceNo` | 字符串/null | 规范化后原流水号；作废保留，不输出内部生成列 active_reference_no |
| `status` | ACTIVE/VOID | 回款当前状态 |
| `note` | 字符串/null | 原备注；作废原因不会覆盖它 |
| `voidReason` / `voidedAt` | 字符串/null | ACTIVE 时均 null；VOID 时作废原因与时间 |
| `allocatedAmount` | 金额字符串，非空 | ACTIVE 时所有历史核销行金额合计；VOID 时 `"0.00"` |
| `unallocatedAmount` | 金额字符串，非空 | ACTIVE 时 amount-allocatedAmount；VOID 时 `"0.00"` |
| `createdAt` / `updatedAt` | 时间戳字符串，非空 | 创建/最后变更时间；追加核销和作废更新 updatedAt |

`GET /api/payments/{id}` 要求合法 ID，不存在返回 404，不接受 query。详情及三个写接口成功结果额外返回 `allocations` 数组，允许空数组；列表不含该字段。明细按 allocation.id 升序，每行只有：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | ID 字符串 | 核销明细 ID |
| `receivableId` / `receivableNo` | 字符串 | 应收 ID / 业务单号 |
| `amount` | 金额字符串 | 该行核销额 |
| `createdAt` | 时间戳字符串 | 本行创建时间 |

同一回款跨多次请求可对同一应收追加，历史会有多行；单个请求内重复应收 ID 则拒绝。作废后这些行全部保留，不能仅相加历史行推断有效核销额，应结合 payment.status 或直接使用 allocatedAmount。明细不提供合同名、应收余额或单行有效状态；应收余额待 A 查询接口提供。

## 5. 创建、追加与作废

三个 POST 必须带幂等头，不允许 query；所有成功结果为第 4 节完整 PaymentDetail 包络。

### 5.1 POST /api/payments

| body 字段 | 必选/可空/省略 | 限制 |
| --- | --- | --- |
| `customerId` | 必选，不可 null | 严格 ID，必须存在且 ACTIVE |
| `paymentDate` | 必选，不可 null | 日期字符串，不得为上海未来日 |
| `amount` | 必选，不可 null | 正金额字符串，两位小数 |
| `method` | 必选，不可 null | 四种方式之一 |
| `referenceNo` | 可省略、可 null | strip 后最多 80 字符；非空仅 ASCII 字母、数字、`/`、`_`、`-`，转大写存储；全局 ACTIVE 流水号唯一，不按客户分组 |
| `note` | 可省略、可 null | strip 后最多 500 字符 |
| `allocations` | 可省略，**不可 null** | 省略或 `[]` 为暂不核销；数组 0..100 行 |

核销行只允许 `receivableId`、`amount`，均必填、不可 null，且分别满足 ID/正金额规则。空行、null 行、额外字段、同请求重复应收均 400。所有目标须属于该客户，合同为 ACTIVE；允许同客户不同合同。核销总额不得大于回款金额，每行不得超过该应收最新余额。任一失败整笔回滚，不生成部分回款/核销。

示意请求（ID 应取真实 A 响应或明确启用的演示 seed；下方实际命令会区分来源）：

```json
{
  "customerId":"1","paymentDate":"2026-11-16","amount":"5000.00",
  "method":"BANK_TRANSFER","referenceNo":"BANK-DEMO-001","note":"一期到账",
  "allocations":[{"receivableId":"1","amount":"3000.00"},{"receivableId":"2","amount":"1500.00"}]
}
```

首次成功 201、status ACTIVE、allocatedAmount `"4500.00"`、unallocatedAmount `"500.00"`、两条核销行，voidReason/voidedAt 为 null。id、paymentNo、核销 id 与时间由服务器生成，不应按示意编号写死。

### 5.2 POST /api/payments/{id}/allocations

```json
{"allocations":[{"receivableId":"1","amount":"500.00"}]}
```

顶层仅允许 allocations，数组必选、不可 null、1..100 行，行规则同上。只新增历史明细，不覆盖原行。回款和目标合同须 ACTIVE；**客户已停用仍可给已有 ACTIVE 回款追加核销**。锁内重新计算可用回款额与应收余额；不得以页面旧余额作为最终依据。不存在的回款/应收返回 404。

在上述 5000/4500 场景追加 500 到第一应收后，成功 200，allocatedAmount `"5000.00"`、unallocatedAmount `"0.00"`，三条历史行；第一应收累计核销 3500，余额 6500，第二应收余额 3500。

### 5.3 POST /api/payments/{id}/void

```json
{"reason":"重复登记，整笔作废"}
```

仅允许 reason；必选、不可 null，strip 后非空且最多 500 字符。成功 200，将 ACTIVE 改为 VOID，设置 voidReason/voidedAt/updatedAt，保留原金额、流水号、备注与所有核销明细；有效核销/未分配金额均 `"0.00"`，相关应收余额恢复。客户已停用仍可作废。

作废不可恢复为 ACTIVE；VOID 不能追加核销。用新键重复作废返回 409 PAYMENT_VOID，用原作废键同请求重试则重放首次 200。作废后可用新创建请求、新幂等键复用相同 referenceNo；原始 VOID 记录的流水号仍保留。

## 6. 三个统计接口与财务口径

### 6.1 系统 / 客户当前快照

`GET /api/reports/summary` 不接受任何 query。`GET /api/reports/customers/{customerId}` 只用路径 ID，也不接受 query；客户不存在 404，停用客户仍可查询。都没有日期筛选，`asOfDate` 只表示上海查询当天，**不是历史时点重建参数**。

| 响应字段 | 类型 | 实际 SQL 口径 |
| --- | --- | --- |
| `asOfDate` | 日期字符串 | 上海当天 |
| `contractAmount` | 金额字符串 | ACTIVE 合同金额总和 |
| `receivableAmount` | 金额字符串 | 全部应收金额总和，不按合同状态过滤；A 应保证只有无应收合同才能取消 |
| `receivedAmount` | 金额字符串 | ACTIVE 回款原始到账额合计，包含尚未核销的款项 |
| `allocatedAmount` | 金额字符串 | ACTIVE 回款关联核销额合计 |
| `outstandingAmount` | 金额字符串 | receivableAmount-allocatedAmount，未分配回款不冲减它 |
| `unallocatedAmount` | 金额字符串 | receivedAmount-allocatedAmount |
| `overdueAmount` | 金额字符串 | 单应收 outstanding>0 且 dueDate<上海当天的余额合计，到期当天不逾期 |

客户快照另含 `customerId`、`customerName` 字符串，各项金额按该客户归属过滤；系统快照不含这两字段。无数据金额均 `"0.00"`。客户停用不排除历史数据。查询在同一只读 REPEATABLE_READ 事务中分别聚合，避免 JOIN 展开重复累计；任一单应收余额或汇总余额为负会报一致性错误，不截为零。

### 6.2 GET /api/reports/payments/daily

| query | 规则 |
| --- | --- |
| `dateFrom`、`dateTo` | 均必填有效日期，包含两端，from<=to，**总天数最多 366**（日期差最大 365）；反向或超长定位 `dateTo` |
| `customerId` | 可选合法 ID；没有客户存在性校验，合法但不存在的客户得到逐日补零数组，区别于客户快照 404 |

仅接受以上三个参数，无分页。data 是数组，日期升序并包含区间每一天，无到账日补零：

```json
{"code":"OK","message":"success","data":[{"date":"2026-11-16","receivedAmount":"5000.00","paymentCount":1}]}
```

paymentCount 为当天当前仍 ACTIVE 的回款笔数，receivedAmount 为其到账额总和，按 paymentDate 分组，不是核销发生日/核销额。后续追加核销不改变到账趋势，后续作废会改变过去到账日的当前有效趋势；不存在历史冻结报表。未来日期区间也允许，通常补零。

### 6.3 演示基准的预期状态（非本次执行结果）

seed 为 C-001、CT-001 合同 15000，两应收 10000/5000、到期日在启动时上海日期后 30/60 天。仅在全新临时演示库且没有其他有效回款时，预期如下：

| 指标 | 初始 | 创建 5000，核销 3000/1500 | 追加 500 到 AR-001 | 作废该笔 |
| --- | --- | --- | --- | --- |
| receivableAmount | 15000.00 | 15000.00 | 15000.00 | 15000.00 |
| receivedAmount | 0.00 | 5000.00 | 5000.00 | 0.00 |
| allocatedAmount | 0.00 | 4500.00 | 5000.00 | 0.00 |
| outstandingAmount | 15000.00 | 10500.00 | 10000.00 | 15000.00 |
| unallocatedAmount | 0.00 | 500.00 | 0.00 | 0.00 |
| AR-001 / AR-002 余额 | 10000 / 5000 | 7000 / 3500 | 6500 / 3500 | 10000 / 5000 |
| 核销历史行数 | 0 | 2 | 3 | 3，全部保留 |

contractAmount 始终 15000.00，overdueAmount 在该新 seed 场景为 0.00。表格为展示文本，API 金额均为两位小数字符串。

## 7. HTTP、业务错误与字段定位

| HTTP / code | B 当前触发条件 | data |
| --- | --- | --- |
| 400 VALIDATION_ERROR | 字段/类型/金额/日期/枚举/长度/分页/未知 query/重复 query/重复核销行/缺失或非法幂等键等 | `{"field":"..."}` |
| 404 RESOURCE_NOT_FOUND | 回款详情或写入目标/应收/客户不存在；客户快照不存在；未知资源路径 | null |
| 409 CUSTOMER_INACTIVE | 停用客户新建回款 | null |
| 409 CUSTOMER_MISMATCH | 目标应收属于其他客户 | null |
| 409 CONTRACT_STATE_CONFLICT | 目标合同已取消 | null |
| 409 ALLOCATION_EXCEEDS_PAYMENT | 核销总额超过创建金额/追加时未分配额 | null |
| 409 ALLOCATION_EXCEEDS_RECEIVABLE | 某行超过锁内应收余额 | null |
| 409 DUPLICATE_BUSINESS_NO | 业务单号或 ACTIVE 流水号唯一键冲突 | null |
| 409 PAYMENT_VOID | 新请求向 VOID 追加核销/再次作废 | null |
| 409 IDEMPOTENCY_CONFLICT | 同键方法/路径/规范 JSON 摘要不同 | null |
| 503 RETRYABLE_CONFLICT | 死锁、锁等待超时；幂等成功记录暂不可读 | null |
| 500 DATA_INTEGRITY_ERROR | 负余额、损坏/不完整的成功幂等记录等一致性异常 | null |
| 500 INTERNAL_ERROR | 未分类服务异常；SQL/堆栈只记日志，不下发页面 | null |
| 405 METHOD_NOT_ALLOWED | 已知路由不支持该方法 | null |
| 415 UNSUPPORTED_MEDIA_TYPE | 请求体媒体类型不受支持，需 application/json | null |

常见 field：`body`、`id`、`customerId`、`paymentDate`、`amount`、`method`、`referenceNo`、`note`、`reason`、`Idempotency-Key`、`allocations`、`receivableId`、`allocations.receivableId`、query 参数名。重复应收 ID 使用 `allocations.receivableId`；核销行 amount/id 格式错误只定位 `amount`/`receivableId`，**没有数组行号或全部错误列表**。前端不能假设总是 `allocations[0].amount`。

`STALE_VERSION`、`STATE_CONFLICT`、`RECEIVABLE_LOCKED`、`CONTRACT_AMOUNT_EXCEEDED` 等在公约中属于 A 业务规则，不能把它们写成 B 当前这 8 个端点已有分支。A 补充时沿用相同 HTTP/包络。

## 8. 幂等、重试及结果未确认处理

1. 每次新业务操作在发送前生成并保存标准 UUID v4（例如浏览器 `crypto.randomUUID()`）。后端接受大小写十六进制并转小写；缺失、空白、非 v4、非标准连字符形式均 400。一个键在三个 B POST 全局唯一，不能为创建/追加/作废共享一个键。
2. 请求摘要递归排序 JSON 对象属性，忽略属性排列/无意义 JSON 空白，**保留数组顺序、字符串原值与显式字段存在性**。`note` 省略和 null、流水号大小写、字符串首尾空格、核销行换序，即使业务意义相同，也不应视作同一请求。不要在重试时重新拼装或修剪请求。
3. 同键、同方法、同规范路径和同规范 JSON 返回首次成功的原 HTTP 状态与完整包络（创建仍为 201），不再执行当前余额检查或业务写入；同键异请求 409。路径包含实际 payment ID，不是模板 `{id}`，不含主机或 query。
4. 幂等 INSERT、业务写入、成功响应快照在同一个 REQUIRES_NEW/READ_COMMITTED 写事务提交；失败连同幂等行一起回滚。并发同键先等待首次提交/回滚；重复键失败事务退出后另开只读事务比较并重放。V1 不清理成功键。
5. 重放快照可以是追加前甚至作废前的 ACTIVE 详情；这是正确行为。成功或重放后重新 GET 当前回款、列表和报表；A 接入后也刷新应收列表/详情。不要用旧响应覆盖当前状态。

| 情况 | 调用方处理 |
| --- | --- |
| 明确 400/404/409 | 展示 code/message/field；本次请求未执行成功。但 IDEMPOTENCY_CONFLICT 表示该键可能已有另一份成功请求，不能据此推断原操作失败。修正数据属于新请求，生成新键；不要用已成功键换内容绕过冲突 |
| 503 RETRYABLE_CONFLICT | 保留原方法/路径/body/key，适当退避后重试整个请求，禁止只重试部分核销行 |
| 超时、断网、连接中断、5xx、非公约响应 | 视为结果未确认，先保存并重放原请求；不能立即生成新键重新登记。即便服务端已提交但响应丢失，原键也能拿回成功快照 |
| 无法恢复原请求 | 先按 referenceNo/业务单号查列表并查看当前详情，与操作记录核对；确认结果前暂停新写入。无流水号时更需保存原快照，不能靠“没看到提示”推定失败 |

当前前端 `api.ts` 设 20 秒超时；`DataContext.tsx` 发送前将 method/path/body/key 快照存 sessionStorage，无法保存则阻止发送；未确认请求阻止其它新写入，可“原请求重试”或在接口测试“恢复并重试原请求”。成功后共享 revision 触发查询刷新。sessionStorage 只保证当前标签页会话，不能保证关闭标签页/重启后恢复或跨标签页互斥，结果未明时不要另开标签页重登。清空历史不会删除待确认请求或服务器数据。`NETWORK_ERROR`、`INVALID_RESPONSE` 是前端本地合成码，不是 B 服务端业务码。

## 9. 可执行 curl 联调脚本（模板，不是本次实测记录）

**以下写操作只在自己新启动的隔离演示实例执行，不对他人正在前端验收的 18080 或正式库执行。** 需要 Bash、curl、Python 3，无 jq 依赖。同一终端按顺序执行各段；不要并发运行第二份脚本。脚本保存 body/key/响应以便重试，不自动换键重发不确定结果。

### 9.1 准备：明确 seed 来源与确认基线

先按 README 启动一个全新 demo。此模式显式加载真实文件 `backend/src/test/resources/demo/R__demo_seed.sql`，其中客户 ID=1、AR-001 ID=1、AR-002 ID=2；这几个值是该临时 seed 的明确定位值，不是可带到其它数据库的假 ID。**正式联调不要抄 1/2：先用 A 的真实客户/应收创建响应或 `GET /api/customers`、`GET /api/receivables` 响应提取 ID，再导出下面三个变量。** B 当前没有客户/应收列表 API，因此在 A 接入前，只有显式 seed 才能使用这组确定值。

```bash
bash
set -euo pipefail
B_API='http://127.0.0.1:18080/api'
B_DOC_TMP=$(mktemp -d)
printf '本次请求与响应保存在：%s\n' "$B_DOC_TMP"
new_key() { python3 -c 'import uuid; print(uuid.uuid4())'; }
B_TODAY=$(python3 -c 'from datetime import datetime; from zoneinfo import ZoneInfo; print(datetime.now(ZoneInfo("Asia/Shanghai")).date())')

# call_api 预期HTTP 文件名 方法 /api之后的路径 [幂等键] [body文件]
call_api() {
  local expected="$1" label="$2" verb="$3" route="$4" key="${5:-}" bodyfile="${6:-}" actual
  local -a args=(-sS --max-time 20 -X "$verb" -H 'Accept: application/json')
  if [ "$verb" = POST ]; then
    args+=(-H 'Content-Type: application/json' -H "Idempotency-Key: $key" --data-binary "@$bodyfile")
  fi
  if ! actual=$(curl "${args[@]}" -o "$B_DOC_TMP/$label.json" -w '%{http_code}' "$B_API$route"); then
    printf '连接失败/结果未确认。保留原body/key，只重试原请求：%s\n' "$label" >&2
    return 1
  fi
  printf '\n%s HTTP %s\n' "$label" "$actual"
  python3 -m json.tool "$B_DOC_TMP/$label.json"
  if [ "$actual" != "$expected" ]; then
    printf '非预期HTTP，停止后续写入；先核对当前状态及原请求。\n' >&2
    return 1
  fi
}

call_api 200 baseline GET /reports/summary
python3 - "$B_DOC_TMP/baseline.json" <<'PY'
import json,sys
d=json.load(open(sys.argv[1]))
assert d['code']=='OK'
s=d['data']
assert s['receivableAmount']=='15000.00' and s['receivedAmount']=='0.00'
assert s['allocatedAmount']=='0.00' and s['outstandingAmount']=='15000.00'
PY
call_api 200 customer GET /reports/customers/1
# 从真实响应取得客户ID；1只用于上述已声明的seed定位。
# 正式联调：由 A 的真实响应填充，不要手写 1/2。例如：
# B_CUSTOMER_ID=$(python3 -c 'import json,sys; print(json.load(open("customer-created.json"))["data"]["id"])')
# B_AR1_ID=$(python3 -c 'import json,sys; print(json.load(open("receivable-1.json"))["data"]["id"])')
# B_AR2_ID=$(python3 -c 'import json,sys; print(json.load(open("receivable-2.json"))["data"]["id"])')
# 仅对明确的 demo seed：客户ID从上面的真实响应获取；应收ID来自已核对的seed。
B_CUSTOMER_ID=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["data"]["customerId"])' "$B_DOC_TMP/customer.json")
B_AR1_ID=1
B_AR2_ID=2
```

若基线断言失败，先确认是否用错实例、已有测试回款或数据被修改，不继续套用下表金额。若 curl 超时导致 Bash 退出，响应目录与写入前保存的 body/key 仍在；重新进入 Bash，恢复 B_API、B_DOC_TMP 和函数后使用文件里的原键/原 body 重试，不从头生成新请求。

### 9.2 创建：5000 到账，核销 3000/1500；从响应取得回款 ID

```bash
B_CREATE_KEY=$(new_key)
printf '%s\n' "$B_CREATE_KEY" > "$B_DOC_TMP/create.key"
python3 - "$B_CUSTOMER_ID" "$B_AR1_ID" "$B_AR2_ID" "$B_TODAY" "$B_CREATE_KEY" > "$B_DOC_TMP/create.body.json" <<'PY'
import json,sys
cid,ar1,ar2,day,key=sys.argv[1:]
print(json.dumps({'customerId':cid,'paymentDate':day,'amount':'5000.00',
  'method':'BANK_TRANSFER','referenceNo':'DEMO-'+key,'note':'接口对接演示',
  'allocations':[{'receivableId':ar1,'amount':'3000.00'},{'receivableId':ar2,'amount':'1500.00'}]},ensure_ascii=False))
PY
call_api 201 create POST /payments "$B_CREATE_KEY" "$B_DOC_TMP/create.body.json"
B_PAYMENT_ID=$(python3 - "$B_DOC_TMP/create.json" <<'PY'
import json,sys
r=json.load(open(sys.argv[1])); assert r['code']=='OK'
p=r['data']; assert p['allocatedAmount']=='4500.00' and p['unallocatedAmount']=='500.00'
assert len(p['allocations'])==2
print(p['id'])
PY
)
printf '%s\n' "$B_PAYMENT_ID" > "$B_DOC_TMP/payment.id"
call_api 200 detail GET "/payments/$B_PAYMENT_ID"
call_api 200 customer_after_create GET "/reports/customers/$B_CUSTOMER_ID"
call_api 200 daily GET "/reports/payments/daily?dateFrom=$B_TODAY&dateTo=$B_TODAY&customerId=$B_CUSTOMER_ID"
call_api 200 filtered GET "/payments?customerId=$B_CUSTOMER_ID&dateFrom=$B_TODAY&dateTo=$B_TODAY&method=BANK_TRANSFER&status=ACTIVE&keyword=DEMO&page=1&size=20"
```

### 9.3 同键重放、同键冲突和字段错误

```bash
# 完全相同的请求重放：仍为201，不新增第二笔。
call_api 201 replay POST /payments "$B_CREATE_KEY" "$B_DOC_TMP/create.body.json"
python3 - "$B_DOC_TMP/create.json" "$B_DOC_TMP/replay.json" <<'PY'
import json,sys
assert json.load(open(sys.argv[1]))==json.load(open(sys.argv[2]))
PY

# 同键换金额：先命中幂等冲突409，不执行新业务。
python3 - "$B_DOC_TMP/create.body.json" > "$B_DOC_TMP/conflict.body.json" <<'PY'
import json,sys
d=json.load(open(sys.argv[1])); d['amount']='5001.00'; print(json.dumps(d,ensure_ascii=False))
PY
call_api 409 conflict POST /payments "$B_CREATE_KEY" "$B_DOC_TMP/conflict.body.json"
# 预期 code=IDEMPOTENCY_CONFLICT，data=null。

# 新键+金额JSON数字：400 VALIDATION_ERROR / field=amount。
python3 - "$B_DOC_TMP/create.body.json" > "$B_DOC_TMP/invalid.body.json" <<'PY'
import json,sys
d=json.load(open(sys.argv[1])); d['amount']=5000; print(json.dumps(d,ensure_ascii=False))
PY
B_INVALID_KEY=$(new_key)
printf '%s\n' "$B_INVALID_KEY" > "$B_DOC_TMP/invalid.key"
call_api 400 invalid POST /payments "$B_INVALID_KEY" "$B_DOC_TMP/invalid.body.json"
# 未知query与重复query均400；不会修改业务数据。
call_api 400 unknown GET '/payments?sort=id'
call_api 400 repeated GET '/payments?page=1&page=1'
```

这几次错误调用的预期只是 code/field，不依赖错误 message 的具体措辞；应人工核对输出。可以另做 allocations=null、未来日期、超额核销、跨客户等验收，但不要使用本文未建立的虚构 ID 来冒充跨客户测试。

### 9.4 追加 500、作废恢复、验证旧快照

```bash
B_ALLOCATE_KEY=$(new_key)
printf '%s\n' "$B_ALLOCATE_KEY" > "$B_DOC_TMP/allocate.key"
python3 - "$B_AR1_ID" > "$B_DOC_TMP/allocate.body.json" <<'PY'
import json,sys
print(json.dumps({'allocations':[{'receivableId':sys.argv[1],'amount':'500.00'}]}))
PY
call_api 200 allocate POST "/payments/$B_PAYMENT_ID/allocations" "$B_ALLOCATE_KEY" "$B_DOC_TMP/allocate.body.json"
call_api 200 after_allocate GET /reports/summary
# 预期有效到账5000、核销5000、未收10000、未分配0。

B_VOID_KEY=$(new_key)
printf '%s\n' "$B_VOID_KEY" > "$B_DOC_TMP/void.key"
printf '%s\n' '{"reason":"接口验收结束，恢复演示余额"}' > "$B_DOC_TMP/void.body.json"
call_api 200 void POST "/payments/$B_PAYMENT_ID/void" "$B_VOID_KEY" "$B_DOC_TMP/void.body.json"
call_api 200 current GET "/payments/$B_PAYMENT_ID"
call_api 200 restored GET /reports/summary
python3 - "$B_DOC_TMP/current.json" "$B_DOC_TMP/restored.json" <<'PY'
import json,sys
p=json.load(open(sys.argv[1]))['data']; s=json.load(open(sys.argv[2]))['data']
assert p['status']=='VOID' and p['amount']=='5000.00'
assert p['allocatedAmount']==p['unallocatedAmount']=='0.00'
assert len(p['allocations'])==3 and p['voidReason'] and p['voidedAt']
assert s['receivedAmount']==s['allocatedAmount']==s['unallocatedAmount']=='0.00'
assert s['outstandingAmount']=='15000.00'
PY
# 原作废键重放成功；新键再次作废409 PAYMENT_VOID。
call_api 200 void_replay POST "/payments/$B_PAYMENT_ID/void" "$B_VOID_KEY" "$B_DOC_TMP/void.body.json"
B_SECOND_VOID_KEY=$(new_key)
printf '%s\n' "$B_SECOND_VOID_KEY" > "$B_DOC_TMP/second_void.key"
call_api 409 void_again POST "/payments/$B_PAYMENT_ID/void" "$B_SECOND_VOID_KEY" "$B_DOC_TMP/void.body.json"

# 作废后重放创建：仍返回最早ACTIVE/4500/500/两行的201快照。
call_api 201 old_create POST /payments "$B_CREATE_KEY" "$B_DOC_TMP/create.body.json"
python3 - "$B_DOC_TMP/create.json" "$B_DOC_TMP/old_create.json" <<'PY'
import json,sys
assert json.load(open(sys.argv[1]))==json.load(open(sys.argv[2]))
PY
call_api 200 latest GET "/payments/$B_PAYMENT_ID"
call_api 200 daily_restored GET "/reports/payments/daily?dateFrom=$B_TODAY&dateTo=$B_TODAY&customerId=$B_CUSTOMER_ID"
# 最新详情仍VOID、三行历史；每日趋势有效到账0、笔数0。
```

作废恢复指应收余额恢复，**不是将 VOID 回款恢复 ACTIVE**。需要验证流水号释放时，可在确认本流程完成后用新的创建键、相同 referenceNo 再登记，并再次作废；不要把原创建键重放当作重新登记。重试恢复示例：`B_CREATE_KEY=$(cat "$B_DOC_TMP/create.key")`，随后调用原来的 `call_api 201 ... /payments "$B_CREATE_KEY" "$B_DOC_TMP/create.body.json"`。不要复用响应文件名覆盖首次成功证据。

## 10. A 必须复用的工程设施、锁与 version

| 现有设施 | A 对接要求 |
| --- | --- |
| `common.Api`、`ApiException`、`ApiErrors` | 统一包络/HTTP/字段错误，新增 A 业务分支；不要另做 code:0 或所有错误 HTTP200 |
| `common.Inputs`、`CommonConfiguration` | 共用严格字段/query/ID/金额/日期/枚举/文本、Clock 与 JSON 重复属性拒绝。A 的 version、邮箱、电话、业务编号等校验尚需补齐，工具存在不等于 A 功能已完成 |
| `CustomerWriteLock.lock(customerId)` | 客户创建以外的 A 财务业务写入与 B 共用客户行锁；只能在已开启非只读写事务中调用，不存在404 |
| `ReceivableBalanceQuery` | 复用 EFFECTIVE_ALLOCATION SQL 与 outstanding(id)，只统计 ACTIVE 回款，负余额报错 |
| `payment/`、`report/`、B 三表、已有前端 B 表单 | 直接复用，不再建立第二套核销、作废、报表、幂等表或另一个后端入口 |

A Service 使用 `READ_COMMITTED`、`rollbackFor=Exception.class` 写事务；可先只读不可变归属定位客户，取得共同客户锁后重新读取状态/version/金额，才做业务检查或更新。子锁统一合同 ID 升序 → 应收 ID 升序 → 回款 ID 升序；B 在最前面占用幂等键。不能在客户锁前读余额或持旧快照更新，也不要锁内等待前端/人工/外部服务。

A 编辑/状态请求使用整数 version 做比较更新，成功 version+1，过期返回 409 STALE_VERSION。**B 只改变派生余额，不修改 A 业务字段或 version**，因此 A 不能仅靠 version 防止覆盖核销相关字段，必须同时在客户锁内检查全部核销历史。

应收状态按有效核销计算：余额0为 PAID，有有效核销且余额>0为 PARTIAL，否则 UNPAID；overdue 独立为余额>0且 dueDate<上海当天。任何 `payment_allocation` 历史存在（包括 VOID 关联行）即锁定应收 amount/dueDate，仅允许携带原金额/日期更新 description。合同应收合计不得超合同金额；合同仅无应收时可取消，归属与业务编号不可改。A 无需把自己的写接口强行接入 B 专用 IdempotentWrites，公约 v1.0 只要求三个 B POST 使用该机制。

## 11. 正式 V1 与 fixtures 迁移接入步骤

1. A 在 `backend/src/main/resources/db/migration/V1__core_tables.sql` 提供正式 customer/contract/receivable DDL，与公约一致；保留 B 的 V2，不修改成两套 schema.sql，也不运行 ddl-auto=update/create。
2. `src/test/resources/fixtures/V1__a_tables.sql` 是 B 隔离测试的 A 三表夹具，不是 A 正式模块。它和正式 V1 同为版本1，不能同时扫描。
3. 同批改动调整 `BIntegrationTest.properties()` 的 `spring.flyway.locations` 为仅 `classpath:db/migration`，调整 `SchemaTest` clean 与 migrate 两处 locations，移除 fixtures。
4. 调整 `backend/scripts/test_mysql.py` 演示模式 `SPRING_FLYWAY_LOCATIONS`，保留正式迁移与显式启用的 demo seed，去除 fixtures；移除或停止使用旧夹具。demo seed 留在 test/resources，不进入正式迁移和生产数据。
5. 从全新隔离空库执行正式 V1→V2 和全套测试。已运行过夹具 V1 的库不要直接替换迁移文件；重建测试库，真实已有数据库另定迁移方案，不自动 baseline/clean。

当前只有 B V2 的正式 JAR 在空库缺少父表会失败，是已知未接 A 边界。独立 demo 能启动，是脚本显式加入 fixtures 与 demo，不是正式 V1 已交付。原测试通过不能代替 A 新迁移或真实 A/B 并发测试。

## 12. 当前前端边界与 A 的实际接入任务

现有 React/TypeScript/Vite/Fluent UI v9 前端已连接 B：总览7项金额/14日趋势/最近5笔、回款筛选与分页/登记/详情/历史/追加/作废、系统/客户统计与最多366天趋势，以及8路由原始接口测试、历史重放和待确认恢复。普通表单有严格金额/ID/日期和重复应收预校验；原始接口测试保留发送非法 JSON/query 的能力以检查后端。

`src/pages/Pending.tsx` 的客户/合同/应收页面是布局和字段预览，列表无虚构数据，不请求 A API，保存禁用。已有客户 ID 跳转 B 客户报表不意味着客户管理已接通。A 接入需要：

- 新增 A DTO 和真实请求服务，按实际 GET/POST/PUT/PATCH 路由扩展客户端白名单；现有 `api.ts` 只允许 B 的 GET/POST，不能仅打开保存按钮。
- 替换 Pending 为真实列表、详情、创建、整体编辑、状态动作与 version 管理；编辑页携带真实 version，409 过期时提示刷新，不静默覆盖。
- 把预览筛选映射到公约：应收使用 `dueFrom`/`dueTo`，不能直接发送 Pending 的本地 `dateFrom`/`dateTo`；应收 API 没有 keyword，预览共用关键词控件不能原样提交；合同列表 v1.0 仅支持 customerId/status/keyword/page/size，不能擅自追加签约日期参数。
- 完善客户/合同/应收选择与关联真实 ID、应收余额展示；当前 B 登记依赖输入真实 ID，“填入演示数据”只适用于显式 seed，不能用作正式客户选择器。
- 沿用统一包络、金额精度、错误处理和成功刷新；A 的 PUT/PATCH 接入不能直接套用当前仅识别 POST 的 pending/write 逻辑，需要明确扩展适用范围。前端提示不能替代后端状态、锁、version 与金额保护。

## 13. 对接责任矩阵与验收清单

| 交付项 | 主责 | 协作/确认 | 完成标准 |
| --- | --- | --- | --- |
| B 三表/V2、8接口、幂等、核销/作废与统计 | B | A、前端 | 维持公约与现有回归；缺陷修复同步文档 |
| A 三表正式V1、客户/合同/应收API、version/历史保护 | A | B | 同工程实现；真实请求和并发测试通过 |
| 公共校验/错误/锁/余额SQL/时区 | A+B共同维护 | 前端 | 不分叉口径；契约变更同步公约、代码和材料 |
| A 页面真实接入与B页面联动刷新 | 前端对接人员+A | B | 真实ID/DTO/version；空态、错误、成功/过期刷新可验证 |
| 空库迁移、真实A/B并发、完整闭环 | A+B | 前端 | 同一正式迁移、真实服务路径，不以模拟事务代替 |
| 最终验收、报告/截图/备份恢复、代码提交 | 双方本人及用户按约定确认 | 各模块负责人 | 用户验收后再提交；阶段证据不冒充整体验收 |

- [ ] A 收到完整工作区，记录实际文件/源码摘要；确认远端与未提交代码的区别。
- [ ] 在自己隔离环境运行 B 回归，并从空库验证正式 V1+V2，无版本1冲突；确认 fixtures/demo 不进入正式 JAR 迁移。
- [ ] 全部8端点 HTTP/包络/字符串ID与金额符合本文；未知/重复query、未知/重复JSON字段、null/省略/长度边界都有可读错误。
- [ ] 列表全部筛选、固定排序、分页空页与total正确；详情历史和VOID金额展示正确。
- [ ] 从真实A接口建立客户/合同/两应收，完成5000登记→3000/1500核销→追加500→作废→应收余额恢复与历史保留。
- [ ] 超回款、超应收、跨客户、停用客户新建、取消合同核销失败，且业务和幂等行完整回滚；允许停用客户的已有回款追加/作废。
- [ ] 同键同请求/对象属性换序重放，同键异内容/路径冲突；作废后创建旧快照重放与新GET现状明确区分；失败键不留成功记录。
- [ ] 两请求竞争余额、同键并发、锁超时/死锁整体回滚；用真实A Service验证改应收/合同、version过期与B核销的互斥，不只复用B模拟A测试。
- [ ] 日趋势包含两端/最多366天/补零/未知客户补零，客户快照未知客户404；当前有效到账与核销金额不混算，作废影响过去到账日趋势。
- [ ] 前端A保存有真实API、version与筛选映射；确认网络中断重试原快照、旧成功重放后的刷新与当前标签页存储边界。
- [ ] 同一套正式DDL、数据字典、ER图、API文档、截图与最终报告相符；最后由用户验收并决定提交/推送。

子 agent 初稿核对读取了 PaymentController/PaymentInput/PaymentService/PaymentQueries/IdempotentWrites、ReportController/ReportService、common 工具、公约、交接及前端实现；初稿阶段仅做只读查询。

**主 agent 复核实测（2026-11-16）：** 将第9节各 Bash 代码块按顺序保存为脚本，去掉用于手动切换 shell 的首行 `bash`，仅将地址改到另一套全新临时演示实例 `18081` 后执行。共22次 HTTP 调用，所有预期状态及内置金额/历史/快照断言通过，脚本退出码0；最终有效回款和核销0、未收15000。具体请求响应见[接口文档示例实测日志](../课程报告材料/前端阶段材料/测试证据/接口文档示例实测.log)。该记录证明现有B接口及示例可运行，不代表A正式迁移、A接口或全系统验收完成。
