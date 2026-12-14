# 客户回款 · 财务工作台

> **2026-11-16 分支交付更新：** 用户已授权先提交并推送 `feature/payment-allocation`，供 A 拉取继续开发；这不表示最终业务验收完成。下文早期“未提交/待验收后提交”属于开发阶段记录。本次不合并 main。

React + TypeScript + Vite + 官方 Fluent UI v9 的浅色前端，遵循[公约 v1.0](../任务规划/数据库与接口开发公约.md)。总览、回款、统计和接口测试连接真实成员 B 后端；客户、合同、应收提供完整界面预览，提交禁用，列表无伪造数据。尚未用户最终验收，代码未提交。

## 启动

需要 Node.js 22.12+（22.x）或 24 LTS+、npm、Python 3。独立演示还需 JDK17、Maven3.9+、本地 MySQL 可执行工具。后端只操作临时数据库，退出清空。首次在根目录安装：

```bash
cd frontend
npm ci
cd ..
python3 scripts/dev_frontend.py
```

打开 <http://127.0.0.1:5173>。Ctrl+C 关闭前后端并删除临时演示数据库。脚本默认只监听127.0.0.1，端口被占用会直接退出；支持 `--api-port 18081 --ui-port 5174`。本机自动识别 `~/.cache/customer-payment-tools/` 中已有工具，其他电脑按后端说明设置 JAVA_HOME、MAVEN_BIN、MYSQL_BIN。

本机终端默认 Node23，安装依赖、运行测试前可选择已缓存的 Node24：

```bash
export PATH="$HOME/.cache/customer-payment-tools/node-runtime/node_modules/node/bin:$PATH"
```

也可开两个终端：

```bash
# 终端一，项目根目录（JAVA_HOME等按 backend/README.md 设置）
python3 backend/scripts/test_mysql.py --demo --port 18080

# 终端二
cd frontend
npm run dev
```

开发与 `npm run preview` 的 `/api` 均代理到 `http://127.0.0.1:18080`。已有后端可复制 `.env.example` 为 `.env.local`，设置 API_TARGET，重启 Vite。接入实际数据时不要使用“填入演示数据”。生产部署应由反向代理将 `/api` 转发至同一个 Spring Boot；静态 dist 本身不含代理服务器。

## 页面与操作

| 页面 | 已实现 |
| --- | --- |
| 资金总览 | 7项真实金额、14天有效到账趋势、最近5笔回款、快捷入口 |
| 客户 / 合同 / 应收 | 筛选、空表、详情和新增编辑预览；标明待接入，保存禁用；客户 ID 可查 B 报表 |
| 回款 | 条件查询、分页、登记、详情、核销历史、追加核销、必填原因确认作废 |
| 统计 | 系统 / 客户当前快照、最多366天的每日趋势、精确日明细 |
| 接口测试 | 8个 B 路由、原始 query/JSON/幂等键、HTTP及业务响应、历史、原请求重放、待确认恢复 |

演示库客户 ID `1`，应收 ID `1/2`，应收额 `10000.00/5000.00`。登记弹窗“填入演示数据”仅填写：到账 `5000.00`，核销 `3000.00/1500.00`，不自动发送。重复演示前作废上一笔回款，避免应收余额不足。

金额和 ID 为字符串，不使用 JavaScript Number 做金额运算；本地合计使用 BigInt 分。业务表单要求金额正数且两位小数，不自动舍入；原始接口测试故意保留非法载荷能力。客户归属、启停状态和最新余额由服务器最终校验。

每个新业务写请求生成 UUIDv4；发送前保存 method/path/body/key 快照到 sessionStorage。网络中断、超时、5xx或非公约响应视为结果未确认，阻止新的写入；使用“原请求重试”或前往接口测试“恢复并重试原请求”。刷新页面仍保留，关闭标签页后会话可能清除，不保证跨标签页或重启恢复。结果未明时不要另开标签页重新登记；先按流水号核对后端。清空历史不会删除待确认操作，也不会删除服务器数据。

成功写入后重新 GET 当前详情、列表和统计。接口测试历史显示原响应，幂等重放可以返回作废前旧快照；当前状态以新的 GET 为准。无需登录，未加入权限、用户体系或虚构通知。

## 验证

```bash
cd frontend
npm test
npm run build
npm run format:check
# 先启动全新的独立演示后端；测试会真实登记并在成功流程末尾作废。
npx playwright install chromium --only-shell
npm run test:e2e
```

已安装其他兼容 Chromium 时可用 `CHROMIUM_PATH=/absolute/path/to/chromium npm run test:e2e`。本机测试使用缓存 Chromium headless131。浏览器测试假设基线为应收15000、有效回款0，禁止对共享/正式数据库执行。测试失败可能留下临时有效回款，重启独立演示后端重置数据后再运行。

截图复现（仅独立演示后端、5173端口、15000应收/0有效回款）：`node scripts/capture-evidence.mjs`，可同样指定 CHROMIUM_PATH。脚本实际登记、截图、追加核销、作废并记录响应；不要对共享库运行。

证据和人工验收见[前端阶段材料](../课程报告材料/前端阶段材料/前端开发与验收记录.md)。报告截图是临时演示环境的真实截图，作废测试记录仍展示历史，不代表 A 正式功能完成。

## 结构与 A 接入点

- `src/lib/domain.ts`：DTO、严格金额/ID/日期、BigInt合计、公约枚举。
- `src/lib/api.ts`：B 路由白名单、不可变快照、20秒超时、HTTP与业务包络。
- `src/components/DataContext.tsx`：共享请求、历史、待确认恢复、成功后刷新。
- `src/components/Payment*`：业务弹窗，表单与当前详情。
- `src/pages/Pending.tsx`：A 三页面字段与布局；当前不请求 A API。
- `src/pages/ApiLab.tsx`：专用于测试的可编辑原始请求，不作为普通业务表单。
- `src/styles.css`：统一配色、数字排版、响应式、可见焦点与 reduced motion。

A 接入时新增各自类型与服务白名单，替换 Pending 为真实列表/CRUD，沿用包络、版本号与客户锁公约；不能仅启用保存按钮。合同 customerId/contractNo 不可改，应收的历史锁定规则必须由后端执行。无需重写 B 请求客户端和业务弹窗。现有 B 白名单未提前开放 A 路由。
