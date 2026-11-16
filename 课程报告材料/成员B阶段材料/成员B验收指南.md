# 成员 B 人工验收指南

本轮实现按开发公约 v1.0，待你验收后再本地提交。当前分支 `feature/payment-allocation`，未执行暂存、提交或推送。A 的真实代码和 AI 前端还未提供，验收先覆盖 B 后端。

## 1 启动

在仓库根目录运行，保持该终端开启：

```bash
export JAVA_HOME="$HOME/.cache/customer-payment-tools/amazon-corretto-17.jdk/Contents/Home"
export MAVEN_BIN="$HOME/.cache/customer-payment-tools/apache-maven-3.9.11/bin/mvn"
python3 backend/scripts/test_mysql.py --demo --port 18080
```

该命令新建隔离临时 MySQL，预置客户 ID 1、合同 15000、两笔应收 ID 1/2，金额分别为 10000 和 5000。只监听 127.0.0.1；Ctrl+C 停止并清除本次数据，重新运行恢复初始状态。其他电脑先按照 backend/README.md 设置对应工具路径。

## 2 基准回款

在另一个终端先看初值，再创建回款：

```bash
curl -s http://127.0.0.1:18080/api/reports/summary
curl -s -i http://127.0.0.1:18080/api/payments \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 11111111-1111-4111-8111-111111111111' \
  --data '{"customerId":"1","paymentDate":"2026-11-11","amount":"5000.00","method":"BANK_TRANSFER","referenceNo":"DEMO-001","allocations":[{"receivableId":"1","amount":"3000.00"},{"receivableId":"2","amount":"1500.00"}]}'
```

新建应为 HTTP 201，记下 data.id（新临时库第一笔通常为 1，下列命令按 1 演示；以实际返回为准）。金额和 ID 均为 JSON 字符串；allocatedAmount=4500.00、unallocatedAmount=500.00。

```bash
curl -s http://127.0.0.1:18080/api/payments/1
curl -s http://127.0.0.1:18080/api/reports/customers/1
curl -s 'http://127.0.0.1:18080/api/payments?page=1&size=20&status=ACTIVE'
curl -s 'http://127.0.0.1:18080/api/reports/payments/daily?dateFrom=2026-11-10&dateTo=2026-11-12'
```

客户汇总：合同和应收均为 15000.00，实收 5000.00，核销 4500.00，未收 10500.00，未分配 500.00。每日趋势只有 11 月 11 日为 5000.00、1 笔，其余日为零。

## 3 重试与失败

原样重发创建命令：仍为 201，响应业务内容与第一次相同；查询列表总数保持 1。把同键请求 amount 改成 6000.00，应得到 409 IDEMPOTENCY_CONFLICT。

用新键尝试追加 501.00，应得到 409 ALLOCATION_EXCEEDS_PAYMENT，明细保持两行：

```bash
curl -s -i http://127.0.0.1:18080/api/payments/1/allocations \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 22222222-2222-4222-8222-222222222222' \
  --data '{"allocations":[{"receivableId":"1","amount":"501.00"}]}'
```

将金额改为 500.00，可复用这个失败键，因为失败未保留幂等记录。此时核销 5000.00、未分配 0.00、历史明细三行；同一回款对同一应收分两次核销有效。省略幂等头、金额传数字或未知字段应为 400。

## 4 作废与审计

```bash
curl -s -i http://127.0.0.1:18080/api/payments/1/void \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 33333333-3333-4333-8333-333333333333' \
  --data '{"reason":"验收纠错"}'
curl -s http://127.0.0.1:18080/api/payments/1
curl -s http://127.0.0.1:18080/api/reports/customers/1
```

作废后 status=VOID，原 amount/referenceNo/note 和所有核销行保留；allocatedAmount/unallocatedAmount 都是 0.00。未收恢复 15000.00，实收和有效核销恢复 0.00。用新键再次作废应 409 PAYMENT_VOID；用原作废键重试应重放成功。新建另一笔回款可以复用 DEMO-001 流水号。

## 5 自动检查及验收记录

```bash
python3 backend/scripts/test_mysql.py -- clean verify -Duser.timezone=America/New_York
```

预期 20 项测试通过、BUILD SUCCESS；自动检查覆盖真实数据库约束、并发余额保护、幂等、故障回滚和时区。完整结果与测试方法见同目录《成员B开发与测试记录.md》。测试中的 A 写入为模拟事务，A version 防覆盖和 AI 前端待真实联调。

- [ ] 我已核对登记、追加核销、作废和统计结果。
- [ ] 我已核对幂等重试与失败请求。
- [ ] 我已查看报告材料和测试记录。
- [ ] 我确认本轮 B 后端可本地提交。

在你明确确认最后一项前，保持所有开发改动未提交；不合并 main。
