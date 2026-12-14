# customer-payment-system

客户回款数据库系统课程项目，采用 Java / Spring Boot / MySQL，规划实现客户、合同、应收款、回款核销及统计管理。

## 当前状态

仓库已保留课程原始资料、A/B 分工、开发公约和报告设计初稿。当前本地工作区已实现成员 B 后端与七页前端（仅 B 接口真实接入），A 的客户、合同、应收及正式迁移待完成。用户已授权将现有代码、交接文档和阶段证据提交并推送到 `feature/payment-allocation` 供 A 接续开发；最终业务验收仍待进行。

## 资料入口

- [数据库与接口开发公约](任务规划/数据库与接口开发公约.md)：表字段、主外键、DDL、REST API、金额口径、并发与幂等规则。
- [成员 A 任务](任务规划/成员A任务.md)：客户、合同、应收款与数据库设计。
- [成员 B 任务](任务规划/成员B任务.md)：回款、核销、统计与测试。
- [总体任务完成路径](任务规划/总体任务完成路径.md)：阶段、协作和验收。
- [课程报告材料索引](课程报告材料/README.md)：Markdown/Word 初稿、数据字典、测试用例表及 Mermaid 图稿。

仓库根目录的四份 Word 文件为课程指导书、课程说明、2026 报告要求和封面模板，保留原始文件名。

## 协作约定

原资料保存在 `docs/course-materials`；当前本地开发分支为 `feature/payment-allocation`。成员 A/B 以公约为共同基线。本次按用户明确授权先交付代码分支，后续继续阶段验收；合并 `main` 需单独评审。

代码已分别放入 `backend/`、`frontend/`，数据库迁移随后端统一管理。数据库密码保存在未跟踪的本地配置中，仓库只保留无真实密码的配置示例。

## 开发与交接

- [B 后端运行说明](backend/README.md)
- [前端运行与测试](frontend/README.md)
- [B 向 A 的开发交接](任务规划/成员B向成员A开发交接.md)
- [B 接口交付与对接文档](任务规划/成员B接口交付与对接文档.md)
- [前端验收与报告材料](课程报告材料/前端阶段材料/前端开发与验收记录.md)

首次 `cd frontend && npm ci` 后，回到根目录运行 `python3 scripts/dev_frontend.py`，启动隔离演示前后端。环境要求见运行说明；Ctrl+C 清理临时演示数据。

## 成员 A 获取代码

本次交付分支：[`feature/payment-allocation`](https://github.com/JJjjjj-hub/customer-payment-system/tree/feature/payment-allocation)。该分支包含B后端、七页前端、接口文档和阶段材料；A模块的正式迁移与API继续由A补齐。

首次获取：

```bash
git clone --branch feature/payment-allocation https://github.com/JJjjjj-hub/customer-payment-system.git
cd customer-payment-system
```

已有本地仓库时先 `git fetch origin`，再从 `origin/feature/payment-allocation` 建立A自己的开发分支；保留自己的未提交改动，避免直接覆盖或重置。请先读开发交接，再按接口文档联调。历史报告里的“未提交”描述反映采集证据时的状态，以本节分支交付信息为准。
