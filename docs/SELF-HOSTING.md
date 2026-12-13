# 自托管

[自动部署、扩容和恢复](DEPLOY.md)

本地配置见 [首页](../README.md)。`site/wrangler.jsonc` 使用示例资源编号。远程实例需在自己的 Cloudflare 账户创建资源并填写实际绑定。

| 绑定 | 用途 | 迁移目录 |
| --- | --- | --- |
| `DB` | 站主业务数据 | `site/drizzle/` |
| `AUTH_DB` | 账号和会话 | `site/auth-migrations/` |
| `SHARED_FOOD_DB` | 共享食物库 | `site/shared-food-migrations/` |
| `BUCKET` | 站主的私有文件 | R2 |
| `PASSWORD_HASHER` | 站点密码服务 | Worker Durable Object |

远程部署时为 Worker 配置自己的自定义域名，设置 `SONGJIAN_SITE_URL` 为其 HTTPS 来源，设置 `SONGJIAN_OWNER_EMAIL`，并保持 `WEBSITE_AUTH_ENABLED=1`。本机 HTTP 仅用于显式启用的环回地址。用 Wrangler 的 `d1 migrations apply <绑定> --remote` 分别初始化三个数据库。创建初始站主时，在操作员终端使用与远程站点一致的邮箱和临时密码环境变量，运行 `npm run db:bootstrap-owner -- --remote`。脚本遇到已有账号会停止。公开构建与部署顺序见[发布检查](OPEN-SOURCE-RELEASE.md)。

默认使用站点邮箱密码。若启用 Cloudflare Access 邮箱验证码，需同时设置 `ACCESS_TEAM_DOMAIN` 与 `ACCESS_AUD`，并按自己的 Access 应用配置回调访问。额外私人空间可通过 `PRIVATE_SPACE_MEMBERS` 配置，每个成员使用独立业务 D1 和 R2。

## 候选版功能范围

首版包含从固定 openGym 源码构建的浏览器训练端和私有同步 Worker，不包含 Gym visual 插画或原生 App 安装包。专属主题、语音模型和照片处理模型不随候选版分发。中转当前覆盖常驻助手，保留网站已有的写入确认流程。助手可以通过直连进行联网检索。独立的餐食照片识别、营养教练和食物标签任务仍需另配服务。
