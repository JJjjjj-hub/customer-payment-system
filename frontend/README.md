# 客户回款 · 财务工作台

React + TypeScript + Vite + Fluent UI v9。客户、合同、应收、回款和统计均连接同一个后端，遵循[开发公约 v1.0](../任务规划/数据库与接口开发公约.md)。

## 启动

需要 Node.js 22.12+ 或 24+ 和 npm。在两个终端分别运行下列命令。Windows 环境设置见[项目说明](../README.md)。

```bash
# 终端一，项目根目录（JAVA_HOME等按 backend/README.md 设置）
python3 backend/scripts/test_mysql.py --demo --port 18080

# 终端二
cd frontend
npm ci
npm run dev
```

开发与 `npm run preview` 的 `/api` 均代理到 `http://127.0.0.1:18080`。已有后端可复制 `.env.example` 为 `.env.local`，设置 API_TARGET，重启 Vite。接入实际数据时不要使用“填入演示数据”。生产部署应由反向代理将 `/api` 转发至同一个 Spring Boot；静态 dist 本身不含代理服务器。

## 页面与操作

| 页面 | 已实现 |
| --- | --- |
| 资金总览 | 7项真实金额、14天有效到账趋势、最近5笔回款、快捷入口 |
| 客户 / 合同 / 应收 | 查询、分页、详情、新增及编辑；客户启停、合同取消；应收显示有效核销、余额与逾期 |
| 回款 | 条件查询、分页、登记、详情、核销历史、追加核销、必填原因确认作废 |
| 统计 | 系统 / 客户当前快照、最多366天的每日趋势、精确日明细 |
| 接口测试 | 8个 B 路由、原始 query/JSON/幂等键、HTTP及业务响应、历史、原请求重放、待确认恢复 |

演示库客户 ID `1`，应收 ID `1/2`，应收额 `10000.00/5000.00`。登记弹窗“填入演示数据”仅填写：到账 `5000.00`，核销 `3000.00/1500.00`，不自动发送。重复演示前作废上一笔回款，避免应收余额不足。

金额和 ID 为字符串，不使用 JavaScript Number 做金额运算；本地合计使用 BigInt 分。业务表单要求金额正数且两位小数，不自动舍入；原始接口测试故意保留非法载荷能力。客户归属、启停状态和最新余额由服务器最终校验。

回款、追加核销和作废请求生成 UUIDv4，发送前将请求快照存入 sessionStorage。遇到网络中断、超时、5xx 或无效响应时，可在接口测试中恢复并重试原请求。客户、合同、应收编辑传入当前版本号，版本过期时可重新读取详情再编辑。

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

## 结构

- `src/lib/domain.ts`：DTO、严格金额/ID/日期、BigInt合计、公约枚举。
- `src/lib/api.ts`：路由白名单、不可变快照、20秒超时、HTTP与业务包络。
- `src/components/DataContext.tsx`：共享请求、历史、待确认恢复、成功后刷新。
- `src/components/Payment*`：业务弹窗，表单与当前详情。
- `src/pages/BusinessRecords.tsx`：客户、合同和应收工作台。
- `src/pages/ApiLab.tsx`：专用于测试的可编辑原始请求，不作为普通业务表单。
- `src/styles.css`：统一配色、数字排版、响应式、可见焦点与 reduced motion。

