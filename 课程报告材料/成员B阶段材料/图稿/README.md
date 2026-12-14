# 回款事务流程图稿

- `回款事务流程.json`：可编辑的 Archify workflow 源。
- `回款事务流程.html`：独立可浏览图，内含交互查看与导出工具。
- `回款事务流程.png`：从实际渲染图裁取并用于报告的静态插图。
- `回款事务流程.visual-check.json`：与当前 HTML 内容 SHA-256 绑定的自动浏览器检查结果。
- `回款事务流程.visual-check.1440x900.light.png`、`...dark.png`、`...2048x1320.light.png`、`...dark.png`：检查生成的亮暗主题端点截图；四种视口 1440×900、1600×1000、1920×1080、2048×1320 均通过容纳检查。

检查结果：Archify 2.17.0-dev.1，showcase 9/9，错误 0、警告 0；实际 Chrome Headless Shell 自动浏览器检查 `status=pass`。人工审阅看过 2048×1320 亮色和 1440×900 暗色页面截图；节点、文字、箭头清晰，无重叠或溢出。该流程图说明 B 模块事务，不替代系统总架构或最终 ER 图。

## 交付凭证

```text
diagram_type: workflow
output: /Users/mac/Desktop/数据库综合实验/课程报告材料/成员B阶段材料/图稿/回款事务流程.html
specification_sha256: 8ac94239a784197a72cec1dd8802962418dbcccb569a53042d14023991f3ef36
artifact_sha256: db020113788897d0e0536910d84c84c51946c32ad37bd4012d76f313abf329a3
validation: 9/9 showcase, 0 errors, 0 warnings
browser_evidence: passed
visual_review: passed
correction_rounds: 2
```
