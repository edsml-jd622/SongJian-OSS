# 松间 v0.1.0-alpha 发布检查

## 准备独立的 Cloudflare 资源

只用新建测试/发布实例，不复用个人生产库。主站和私有同步 Worker 的 `DB`、`BUCKET` 配置必须指向同一套新资源。将示例 UUID、资源名逐项替换；主站还需要独立的 `AUTH_DB` 和 `SHARED_FOOD_DB`。首发示例仅预配站主 `owner`：额外空间须分别设私有数据库与桶，并为同步 Worker 配置对应绑定。不要给私有同步 Worker 设置域名、路由或 workers.dev 开关。

维护者按自托管文档迁移三库并创建首位账号。先从 `site/` 执行 `npx wrangler deploy --config dist/songjian_open_gym/wrangler.json` 部署私有 Worker，再用 `npx wrangler deploy --config dist/server/wrangler.json` 部署主站。确认两个生成配置指向新资源，且部署输出目录里没有 `.dev.vars`、密钥或数据库文件。

## 发布源码与对应源码下载

1. 仅批准并打包候选源码，不附带 Git 历史、生产配置、上传素材、真实测试数据或运行缓存。核对AGPL v3 许可文件、上游声明和素材授权。
2. 将最终源码 ZIP 的绝对路径设为 `SONGJIAN_SOURCE_ARCHIVE` 并以 `SONGJIAN_PUBLIC_RELEASE=1` 构建。浏览器训练页的「关于」会链接到 `/open-gym/source.html`，用户可从那里下载这一版的对应源码。不要用上游仓库代替对应源码。ZIP 必须匹配实际部署版本，不能只指向 main 最新版。
3. 在全新一次性测试实例做两次独立登录、记录并同步一次训练，再验证饮食记录能保存和读取。可用 `site/scripts/smoke-open-gym.mjs` 验证浏览器入口与双会话同步（以 `release-smoke@example.test` 初始化一个空实例，设置临时 `SONGJIAN_BOOTSTRAP_PASSWORD`，可指定环回 `SONGJIAN_SMOKE_ORIGIN`）。有数据的实例不可运行这项测试。备份恢复应在部署前按自己的运维方案另验。若宣传原生客户端，另行验收 HTTPS 配对与实际设备同步；首发不承诺原生客户端安装包。
4. 在新仓库启用私密漏洞报告和适用的凭据扫描；确认最终源码、录像和附件都只含合成数据。获得所有者公开批准后，再创建公开发行版。

## 制作 GitHub 预发行包

在只包含已核准源码的新仓库中执行以下命令。需要 Git、Node.js 24 和 Python 3.10 以上。校验脚本不解压文件，会逐个对比 HEAD 的 Git 对象，并输出 SHA-256。请将最后一行以 UTF-8 无 BOM 保存为 SongJian-alpha.zip.sha256。

    node audit.mjs
    git archive --format=zip --prefix=SongJian/ -o ../SongJian-alpha.zip HEAD
    python verify-release.py ../SongJian-alpha.zip

使用独立的 SongJian-alpha.zip 附件。GitHub 自动生成的源码下载目录名不同，不能直接交给 cloud.mjs。发布前检查仓库描述、漏洞报告入口和 Actions 结果，勾选预发行标记，使用[发行说明](releases/v0.1.0-alpha.md)。复制到 GitHub Release 时把相对链接改为对应标签的完整网址。
