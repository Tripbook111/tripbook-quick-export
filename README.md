# Quick Tour Proposal

Quick Tour Proposal 是独立的行程报价工具。内网共享版同时支持浏览器和 macOS DMG 客户端，多名员工使用同一个访问密码并共享价格、模板和已保存版本。

> 本仓库用于团队代码查看与技术交流。仓库未附加开源许可证，不代表授权第三方复制、修改、分发或商用。

它与 Tripbook CRM 是两个独立业务：

- CRM 使用端口 `80`；
- 快速导出使用端口 `8081`；
- 两者可以复用同一台 Mac 和同一套自部署 Supabase 基础设施；
- 快速导出使用独立的 `quick_export_*` 数据表，不读取或修改 CRM 业务表。

## 数据范围

- 共享数据：价格库、模板库、已保存快速方案、已保存直接报价、直接报价分组、全局设置；
- 本机数据：员工正在编辑且尚未保存的快速方案和直接报价草稿；
- 分组只用于直接报价，入口位于直接报价页面顶部，可新增和重命名；
- 第一版不提供删除分组，避免历史报价失去归属。

## 本地开发

```bash
npm install
npm test
npm run typecheck
npm run build
```

启动内网服务需要先应用 `supabase/migrations` 中的迁移，并提供以下环境变量：

```text
SUPABASE_URL=http://kong:8000
SUPABASE_SERVICE_ROLE_KEY=<仅服务器保存的 Supabase Secret Key>
QUICK_EXPORT_PASSWORD_SHA256=<访问密码的 SHA-256>
QUICK_EXPORT_SESSION_SECRET=<至少 32 字符的随机值>
PORT=3000
```

`SUPABASE_SERVICE_ROLE_KEY` 只能存在于服务器环境，不能写入浏览器或 DMG。

复制 `.env.example` 为本机环境文件后填写真实配置。公开仓库不包含生产密钥、共享访问密码、报价数据、服务器备份或构建安装包。

## 项目结构

```text
.
├── src/                 # React 页面、组件及报价业务逻辑
├── server/              # 内网 Express 服务与共享数据接口
├── supabase/migrations/ # 快速导出独立数据表迁移
├── public/templates/    # PI、内部成本表及行程 Word 模板
├── electron/            # macOS 桌面客户端入口
├── scripts/             # 打包、签名与维护脚本
├── build/               # macOS 图标和权限配置
└── Dockerfile.server    # 内网服务容器构建文件
```

## 生产部署

生产版本由 CRM 完整部署包统一管理基础设施。快速导出作为独立 Docker 服务运行：

- 局域网浏览器地址：`http://服务器IP:8081`
- 健康检查：`http://127.0.0.1:8081/api/health`
- 数据库：同一 PostgreSQL 中的独立 `quick_export_*` 表
- 备份：CRM 部署脚本的 `public.*` 数据备份会同时包含快速导出共享数据

服务器更新前必须先运行部署包中的“备份数据.command”，然后运行“更新系统.command”。

## DMG 客户端

```bash
npm run desktop:pack:arm64
```

DMG 第一次打开时填写 `http://服务器IP:8081`，以后自动连接。需要更改地址时，在应用菜单中选择“服务器设置…”。

DMG 是内网客户端，不内置另一套数据库；它与浏览器使用同一个密码和同一套共享数据。
