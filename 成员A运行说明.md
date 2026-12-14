# 客户回款数据库系统

`backend/` 是 A/B 共用的 Spring Boot 3.5.7 Maven 工程。用 IntelliJ IDEA 打开 `backend/pom.xml` 并选择 JDK 17。`frontend/` 是 React/Vite 工作台。客户、合同、应收、回款和统计使用同一个后端。

数据库采用 MySQL 8.0.16 或更新版本。Flyway 在空库依次运行正式 V1 和 V2，分别创建基础业务表与回款、核销、幂等表。接口见 [开发公约 v1.0](任务规划/数据库与接口开发公约.md)。

## Windows 本地演示

需要 JDK 17、Maven、Python 3、MySQL Server 8 和 Node.js 22.12+ 或 24+。用两个 PowerShell 终端。终端一从项目根目录启动临时数据库和后端：

```powershell
Set-Location 'E:\Database\DataBase_A'
$env:JAVA_HOME = '你的 JDK 17 安装目录'
$env:MAVEN_BIN = '你的 Maven 安装目录\bin\mvn.cmd'
$env:MYSQL_BIN = 'C:\Program Files\MySQL\MySQL Server 8.0\bin'
python backend/scripts/test_mysql.py --demo --port 18080
```

`mvn` 已在 PATH 时可省略 `MAVEN_BIN`。演示用随机端口的临时 MySQL，预置一个客户、一份合同和两笔应收。按 Ctrl+C 结束演示后，临时数据会清理。

终端二启动前端：

```powershell
Set-Location 'E:\Database\DataBase_A\frontend'
npm ci
npm run dev
```

打开 <http://127.0.0.1:5173>，依次操作客户管理、合同管理、应收管理和回款管理。客户和合同的「详情」中可以查看下一步需要填写的记录 ID。应收页面会随核销和作废显示最新余额。

## 连接本地持久数据库

在 MySQL 中准备空的 `customer_receivables` 数据库，给应用账号授予该库的迁移及读写权限。在当前终端设置 `DB_URL`、`DB_USERNAME`、`DB_PASSWORD`，从 `backend/` 目录运行：

```powershell
mvn spring-boot:run '-Dspring-boot.run.arguments=--server.address=127.0.0.1 --server.port=18080'
```

默认 JDBC URL 使用本机 3306 的 `customer_receivables`，时间使用上海时区。持久库启动后可通过工作台新增业务数据。

## 验证

根目录运行 `python backend/scripts/test_mysql.py -- clean verify`，在隔离库验证正式迁移、A/B 接口、事务和并发。前端目录运行 `npm test`、`npm run build`。启动全新的隔离演示后，可以运行 `npm run test:e2e`；浏览器测试会实际写入演示数据。
