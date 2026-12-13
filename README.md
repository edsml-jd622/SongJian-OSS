# 松间 SongJian

把饮食、训练、日记、账本和旅行计划放在自己的站点上。你可以一个人使用，也可以邀请家人各自开通私人空间。

[English](README.en.md) · [v0.1.0-alpha 发行说明](docs/releases/v0.1.0-alpha.md) · [安装与运维](docs/OPERATIONS.md) · [安全反馈](SECURITY.md)

[交互演示](demo/public/index.html) · [自动部署、扩容与恢复](docs/DEPLOY.md) · [AI 直连与费用](docs/API-COSTS.md)

![松间桌面总览，展示当天的生活日历与记录](docs/demo/overview1280.png)

| 记录一餐 | 安排训练 | 和家人一起用 |
| --- | --- | --- |
| 保存常用配方，按食材重量换算用量。聚餐难以估算时可标记自由饮食。 | 浏览器里用 openGym 记录动作和组数，换设备后接着练。 | 通过邀请开通独立空间，共用食物库，各自保存私人记录。 |

[手机总览](docs/demo/overview390.png) · [手机饮食](docs/demo/meal390.png) · [桌面饮食](docs/demo/meal1280.png)

[离线截图演示（下载后打开）](docs/demo/index.html) · [演示短片](docs/demo/SongJian.webm)

## 选择使用方式

| 你想做什么 | 从哪里开始 |
| --- | --- |
| 先看看界面 | 下载并解压发行包，打开 `demo/public/index.html`。可以尝试添加、修改、删除虚构记录，刷新后重置 |
| 在电脑上试用完整网站 | 按下方步骤启动本机演示。无需 Cloudflare 账号或 AI 密钥 |
| 长期使用 | 按[部署指南](docs/DEPLOY.md)设置 Cloudflare Workers、D1 和 R2。每个空间有独立的业务数据库和文件桶，账号与共享食物库分别管理 |
| 启用 AI | [API 直连](docs/API-COSTS.md)需要配置密钥和预算。使用[订阅中转](ai-bridge/README.md)时，需要一台保持在线的设备 |

网站还支持书影音、物品、订阅、宠物和日程。邀请注册需要验证邮箱并分配预留空间。开启外部 AI 前，请向成员说明哪些内容会发给提供方。

## 本地演示

在全新目录使用 Node.js 24 和 npm，依次执行以下命令。

```sh
node manage.mjs install
node manage.mjs demo
```

打开 http://127.0.0.1:18787/login ，使用终端显示的演示邮箱和随机密码。演示环境与实际部署请分开。请私下保管随机密码。演示只初始化站主，第二个浏览器登录同一账号仍是同一空间。独立账号需单独的 D1、R2、邀请和邮箱验证，详见[运维说明](docs/OPERATIONS.md)。基础功能无需 AI。

Windows 请安装带 npm 的 Node.js 24，重新打开 PowerShell，用 `node -v` 和 `npm.cmd -v` 检查 PATH。若脚本策略限制 npm.ps1，请直接用 npm.cmd。以下命令在仓库根目录执行。

- 已有演示请先正常停服，再运行 `node manage.mjs restart`。保留原密码与 18787 端口。重复运行 demo 会拒绝已有状态。
- 备份请先停服，再运行 `node manage.mjs backup ../snapshot-01`，目标目录必须尚不存在。将 `site/.dev.vars`、绑定配置和同版本源码另行加密保管。快照包含数据和会话，不能上传。
- 恢复请在同版本全新副本运行 `node manage.mjs install`，放回原配置与 `site/.dev.vars`，确认没有 `site/.wrangler/state`。运行 `node manage.mjs restore ../snapshot-01`，再运行 `node manage.mjs restart`，用原账号核对记录和附件。示例路径指向同一个可信快照。
- 可在 site 目录用 `npm run build` 验证构建，用 `npm run typecheck` 验证类型。


| 目录 | 内容 |
| --- | --- |
| [site](site/) | Web 应用、Cloudflare Workers、D1 与 R2 |
| [ai-bridge](ai-bridge/) | 可替换模型提供方的助手中转，运行在自托管者控制的设备上 |

## 手动启动（开发者）

使用 Node.js 24 和 npm。在 `site/` 中执行下面的命令。

```sh
npm ci
npm ci --prefix integrations/open-gym/upstream/frontend --ignore-scripts
npm run db:migrate:local
npm run dev
```

启动前将 [site/.dev.vars.example](site/.dev.vars.example) 复制为 `site/.dev.vars`，设置站主邮箱。首次登录前，在当前终端临时设置 `SONGJIAN_BOOTSTRAP_PASSWORD`（至少 15 个字符），在 `site/` 执行 `npm run db:bootstrap-owner`。完成后清除该环境变量，用站主邮箱和密码打开 `http://127.0.0.1:8787/login`。

站点功能可以独立运行。可使用上方 API 直连，或参见 [AI 中转配置](ai-bridge/README.md)。网站登录由站点负责，模型订阅由各提供方官方客户端负责。

## 自托管与贡献

- [站主 API 费用与直连预算](docs/API-COSTS.md)

- [Cloudflare 配置和数据隔离](docs/SELF-HOSTING.md)
- [第三方来源与许可](THIRD_PARTY_NOTICES.md)
- [贡献与检查](CONTRIBUTING.md)
- [发布检查](docs/OPEN-SOURCE-RELEASE.md)

候选版保留 openGym 浏览器训练和同步，但不附带 Gym visual 动作图片和动画，不包含原生 App 安装包。第三方代码、素材与数据分别依各自许可，详见第三方声明。松间自有代码采用 [GNU AGPL v3](LICENSE)。[openGym 可选素材下载与安装](docs/OPENGYM-MEDIA.md)。

内置 5,854 项食物数据。包装条码在设备上识别，查询时向 Open Food Facts 发送条码。[食物来源与许可](site/public/food-sources.txt)

## 我的空间与偏好同步

在「我的空间」搜索设置。界面语言、减少动效、导航布局和主题按账号同步。开源版内置松间经典主题。语音服务和推送需单独配置，基础设置无需 AI。离线修改在浏览器保留，重新联网、回到页面或前台定期检查时同步。冲突时选择使用云端或保留本机。清除浏览器数据会移除未上传的修改。

从旧版升级前请备份，并按部署方式将业务数据库迁移到 0039（包括每个独立成员的业务库）。认证库和共享食物库无需应用这条迁移。

## openGym 开发测试

安装两个前端的依赖后，从松间仓库根目录运行以下命令。第一条检查松间的账号、同步与署名适配。第二条运行上游完整前端测试，需要 Git、tar、可在 PATH 中找到的 sh 和一份可信的 [openGym 仓库](https://github.com/DuarteSantos8/openGym)。把最后的路径换成它的本地目录。Windows 可使用 Git Bash。

```sh
node --test site/integrations/open-gym/adapter.test.mjs
node site/integrations/open-gym/test-upstream.mjs /path/to/openGym
```

完整测试需要原生工程、服务端源码和测试数据。脚本用 Git 从 [锁定提交](site/integrations/open-gym/upstream.json) 提取所需文件，在临时目录中测试松间随包提供的前端源码，结束后清理。不会把上游媒体或原生应用打入发行包。直接在前端目录运行不带文件名的 npm test 会缺少这些资料。日常网页检查可使用 [CI 中的组件测试命令](.github/workflows/ci.yml)。
