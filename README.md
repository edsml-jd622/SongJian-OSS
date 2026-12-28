![松间 SongJian](docs/demo/songjian.svg)

# 松间 · 自托管的生活记录网站

在同一张日历里回看吃过的饭、完成的训练和写下的日记。可以一个人用，也可以邀请家人，各自保留私人空间。

[English](README.en.md) · [本地演示](#本地演示) · [云端部署](docs/DEPLOY.md) · [数据去向](docs/PRIVACY.md) · [开源致谢](#开源项目与致谢) · [v0.1.0-alpha](docs/releases/v0.1.0-alpha.md)

<p align="center">
  <img src="docs/demo/overview1280.png" width="74%" alt="桌面总览，查看一天的饮食、训练和日历">
  <img src="docs/demo/meal390.png" width="22%" alt="手机饮食记录，查看营养目标与早餐明细">
</p>

[桌面总览](docs/demo/overview1280.png) · [手机总览](docs/demo/overview390.png) · [桌面饮食](docs/demo/meal1280.png) · [手机饮食](docs/demo/meal390.png) · [演示短片](docs/demo/SongJian.webm)

## 先试一顿早餐

下载并解压源码，双击 [demo/public/index.html](demo/public/index.html)。在饮食页添加一份燕麦，改一次份量，再切换到训练或日记。数据只在当前页面里，刷新就能重新开始。这个离线演示只展示部分功能，无需安装、账号或 AI 密钥。

想看完整网站的界面，可以在解压后打开 [截图预览](docs/demo/index.html)，切换手机和桌面视图。截图使用虚构数据。

## 日常怎么用

- **备餐**　保存一份腌料配方。下次输入新的主料重量，配料按比例换算，放一样勾一样。聚餐难估份量时，可以把当天标记为自由饮食。
- **训练**　在浏览器里用 openGym 记录动作、重量和组数，在另一台设备上查看同步结果。
- **回顾**　沿着生活日历找回当天的日记和训练。调整营养目标后，过去的日期仍按当时的目标回顾。
- **家庭使用**　通过邀请开通独立空间，按需共享食物。每位成员使用单独的业务数据库和文件桶，注册需要预留名额并验证邮箱。

还有记账、订阅、旅行、文娱、物品、宠物和日程。先用虚构数据体验 Alpha 版，验证备份能恢复后再导入个人资料。

## 数据放在哪里

本机演示的数据保存在这台电脑上。长期使用可按[部署指南](docs/DEPLOY.md)配置自己的 Cloudflare Workers、D1 和 R2。自托管者负责服务器权限和备份。基础记录无需 AI，条码查询、地图和可选 AI 等功能会联系外部服务。启用前请阅读[数据去向与共享边界](docs/PRIVACY.md)。

[安装与运维](docs/OPERATIONS.md) · [AI 直连与费用](docs/API-COSTS.md) · [安全反馈](SECURITY.md) · [贡献指南](CONTRIBUTING.md)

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

在「我的空间」搜索设置。界面语言、减少动效、导航布局和主题按账号同步。在「外观与交互」选择松间经典、动物岛、海拉鲁、忍者卷轴或大航海。默认使用松间经典。动物岛采用 Lucide 动物与导航图标。语音服务和推送需单独配置，基础设置无需 AI。离线修改在浏览器保留，重新联网、回到页面或前台定期检查时同步。冲突时选择使用云端或保留本机。清除浏览器数据会移除未上传的修改。

从旧版升级前请备份，并按部署方式将业务数据库迁移到 0039（包括每个独立成员的业务库）。认证库和共享食物库无需应用这条迁移。

## 开源项目与致谢

特别感谢 Duarte Santos 和 [**openGym**](https://github.com/DuarteSantos8/openGym) 的贡献者。松间的健身模块集成了 [openGym 1.4.4 的网页客户端](https://github.com/DuarteSantos8/openGym/tree/4171d3cefa946cfa032b0b28f74cea85a2e28a7b)，并适配了私人空间的登录和训练同步。详见[集成与改动记录](site/integrations/open-gym/upstream.json)和[上游署名](site/integrations/open-gym/upstream/NOTICE.md)。

底部导航、手机新增菜单、保存栏和图片过渡效果改编自 Seokwoooo 的 [Lucian UX/UI Prompt](https://github.com/Seokwoooo/lucian-uxui-prompt) 示例。

| 用途 | 项目 |
| --- | --- |
| 界面开发 | [React](https://github.com/react/react) · [TypeScript](https://github.com/microsoft/TypeScript) · [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) |
| 构建与部署 | [Vinext](https://github.com/cloudflare/vinext) · [Vite](https://github.com/vitejs/vite) · [Wrangler](https://github.com/cloudflare/workers-sdk) |
| 数据库与数据校验 | [Drizzle ORM](https://github.com/drizzle-team/drizzle-orm) · [Zod](https://github.com/colinhacks/zod) |
| 控件与图标 | [Base UI](https://github.com/mui/base-ui) · [Radix Primitives](https://github.com/radix-ui/primitives) · [Lucide](https://github.com/lucide-icons/lucide) |
| 表单与操作提示 | [React Hook Form](https://github.com/react-hook-form/react-hook-form) · [Sonner](https://github.com/emilkowalski/sonner) |
| 日记编辑与统计图表 | [Tiptap](https://github.com/ueberdosis/tiptap) · [Recharts](https://github.com/recharts/recharts) |
| 旅行地图 | [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) |
| 条码与文字识别 | [ZXing for JS](https://github.com/zxing-js/library) · [Tesseract.js](https://github.com/naptha/tesseract.js) · [Tesseract.js 语言数据](https://github.com/naptha/tessdata) |
| 图片、PDF 与压缩包处理 | [Photon (cf-wasm)](https://github.com/cf-wasm/cf-wasm) · [PDF.js](https://github.com/mozilla/pdf.js) · [zip.js](https://github.com/gildas-lormeau/zip.js) |
| 训练动作示意图 | [Workout Guide](https://github.com/bryllim/workout-guide) · [Everkinetic](https://github.com/everkinetic/data) |
| openGym 引用的肌肉图与动作文字 | [MuscleMap](https://github.com/melihcolpan/MuscleMap) · [ExerciseDB v1](https://exercisedb.dev/) · [exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) |
| 训练前端测试 | [Vitest](https://github.com/vitest-dev/vitest) · [Happy DOM](https://github.com/capricorn86/happy-dom) |
| 云端文件备份与恢复 | [rclone](https://github.com/rclone/rclone) |

### 开放数据与在线服务

基础食物库使用[台湾食药署食品营养成分资料集](https://data.gov.tw/dataset/8543)和 [USDA FoodData Central](https://fdc.nal.usda.gov/download-datasets/)。扫描条码后，网站会向 [Open Food Facts](https://github.com/openfoodfacts/openfoodfacts-server) 在线查询。旅行模块使用 [Natural Earth](https://www.naturalearthdata.com/) 的地理边界、[GeoNames](https://www.geonames.org/export/) 的城市数据和 [OpenFreeMap](https://github.com/hyperknot/openfreemap) 的地图资源。

许可和改动详见[第三方声明](THIRD_PARTY_NOTICES.md)、[动作示意图署名](site/public/training/workout-guide/ATTRIBUTION.md)和[食物数据来源](site/public/food-sources.txt)。npm 依赖版本见[主站锁文件](site/package-lock.json)与 [openGym 锁文件](site/integrations/open-gym/upstream/frontend/package-lock.json)。

## openGym 开发测试

安装两个前端的依赖后，从松间仓库根目录运行以下命令。第一条检查松间的账号、同步与署名适配。第二条运行上游完整前端测试，需要 Git、tar、可在 PATH 中找到的 sh 和一份可信的 [openGym 仓库](https://github.com/DuarteSantos8/openGym)。把最后的路径换成它的本地目录。Windows 可使用 Git Bash。

```sh
node --test site/integrations/open-gym/adapter.test.mjs
node site/integrations/open-gym/test-upstream.mjs /path/to/openGym
```

完整测试需要原生工程、服务端源码和测试数据。脚本用 Git 从 [锁定提交](site/integrations/open-gym/upstream.json) 提取所需文件，在临时目录中测试松间随包提供的前端源码，结束后清理。不会把上游媒体或原生应用打入发行包。直接在前端目录运行不带文件名的 npm test 会缺少这些资料。日常网页检查可使用 [CI 中的组件测试命令](.github/workflows/ci.yml)。
