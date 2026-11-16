# 成员 B 分阶段开发计划

日期：2026-11-12。规格来源：[开发公约 v1.0](../数据库与接口开发公约.md)。用户要求：阶段开发、质量验证，最终由用户验收后才本地提交；本轮不执行 git add/commit/push。

## 范围与实现设计

在同一个 `backend/` Maven 工程中仅实现 B 的 payment/report 模块及其所需公共响应、校验和事务设施。Spring Boot 3.5.x、Java 17、Spring JDBC、Flyway、MySQL，参数绑定访问数据库。已有规格已经明确业务设计，本次按规格执行，不增减接口语义。

A 尚未交付工程骨架/三张表迁移，因此当前 Maven 入口是 B 的可合并最小运行外壳；A 的 DDL 从公约逐字提取到 test/resources/fixtures，默认生产迁移只含 V2 的 B 三表。A 代码到达后合入同一工程，不能把夹具当 A 正式业务实现。

## 阶段及验收

- [x] 阶段 1：B 表迁移、隔离 MySQL 测试环境；验证外键/金额/流水号/作废审计/幂等键约束。
- [x] 阶段 2：回款创建、追加核销、作废；HTTP 严格输入、字符串金额和 ID、原子事务、落库幂等。
- [x] 阶段 3：分页/筛选、详情、当前汇总、逐日趋势；快照读、独立聚合、补零。
- [x] 阶段 4：真实 MySQL 并发、失败回滚、网络重试、错误码回归；构建可运行包。
- [x] 阶段 5：运行指南、验收步骤、测试证据和报告 B 章节材料；交由用户验收，不提交。

## 文件职责

- `backend/pom.xml`：统一构建与 Java 17 编译，Spring Boot 3.5.x。
- `backend/src/main/resources/db/migration/V2__payment_tables.sql`：payment、payment_allocation、api_idempotency 三表。
- `backend/src/test/resources/fixtures/V1__a_tables.sql`：仅测试使用的 A 三表，公约一致。
- `backend/src/main/java/.../common/`：包络、异常映射、严格参数校验、客户行锁、时间配置。
- `backend/src/main/java/.../payment/`：回款 HTTP、JDBC 读写、幂等及事务。
- `backend/src/main/java/.../report/`：全量快照统计与每日回款。
- `backend/src/test/java/.../`：以 HTTP+实际 MySQL 验证行为，不以 mock 计数代替财务断言。
- `backend/scripts/test_mysql.py`：创建隔离临时实例、执行测试、退出后关闭并清理；不接触用户已有数据库。
- `课程报告材料/成员B阶段材料/`：过程、设计、真实测试结果及人工验收路径。

## 验证方式

每批先添加针对未实现行为的测试，运行并记录失败原因，再实现并验证通过。金额、核销、幂等及数据库相关功能使用真实 MySQL；无 Docker/H2 替代 MySQL 的结论。主要断言为响应与数据库实际状态，以及手工计算的 15000/5000/4500/10500/500 基准。未接入 A 的真实接口和 AI 前端，不宣称已完成全系统联调。

## 当前交付状态

阶段 1–4 已实测通过；阶段 5 已整理材料，用户人工验收仍待进行。完整记录见 `课程报告材料/成员B阶段材料/成员B开发与测试记录.md`。所有开发改动保持未暂存、未提交、未推送；A 真实模块与前端联调另行推进。
