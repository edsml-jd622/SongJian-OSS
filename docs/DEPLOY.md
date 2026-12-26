# 自托管部署与恢复

[English](DEPLOY.en.md)

独立测试站已用单独脚本验证数据恢复。已另行验证 rclone 在两个 R2 桶之间备份、恢复与下载校验。下列命令在自有域名上的完整流程仍待实测。先在独立测试账号和新域名演练。需要 Node 24、npm、tar、已接入 Cloudflare 的空闲主机名、已启用 R2 的账号以及可管理对应 D1、R2、Workers 和域名的 API 令牌。仅使用已核验来源的发行 ZIP，顶层必须为 SongJian/。脚本会执行包内代码。不要使用含生产配置的自制压缩包。

## 首次部署

在源码根目录通过本机安全环境注入 CLOUDFLARE_ACCOUNT_ID、CLOUDFLARE_API_TOKEN、SONGJIAN_DOMAIN（小写主机名）、SONGJIAN_OWNER_EMAIL、SONGJIAN_BOOTSTRAP_PASSWORD（至少 15 位随机密码）和 SONGJIAN_SOURCE_ARCHIVE（ZIP 绝对路径）。SONGJIAN_SLOTS 是初始邀请名额，默认为 0。可选 ACCESS_TEAM_DOMAIN、ACCESS_AUD、API_CHAT_MODE、API_VOICE_DIRECT。邮箱验证策略、隧道和 [AI 密钥及预算](API-COSTS.md) 另行配置。

    node cloud.mjs plan
    node cloud.mjs init --remote

plan 仅显示数量，不检查账号额度。默认需要 3 个 D1、1 个 R2 桶和 2 个 Worker。每个邀请名额再增加 1 个 D1 和 1 个桶。异地恢复需要另一套资源。init 创建数据库和存储桶、迁移、部署两个 Worker 并初始化站主。失败时保留 .local，核对远端已创建资源后重试同一命令。成功后清除环境中的初始密码。私下备份 .local/cloud.json 和对应的版本 ZIP。后续操作使用该目录中保存的站点配置。不要并发操作同一部署。

## 容量

设置 SONGJIAN_MAX_SLOTS 和 SONGJIAN_SPARE（默认 1）。用系统计划任务在同一目录每小时运行 node cloud.mjs scale --remote。达到上限后不会增加。每个名额占一套 D1 和 R2，已领取的名额不会回收。62 是程序上限，实际按账号资源配额设置。新增容量需要重新部署。任务停止时仍可用已有空位。

## 快照和升级

使用仅限目标桶的对象读写凭据时，在 [rclone 配置](https://developers.cloudflare.com/r2/examples/rclone/)中设置 `no_check_bucket = true`，并确认恢复目标桶也在权限范围内。另行配置 rclone 的 R2 连接，将其名称填入 SONGJIAN_RCLONE。每次操作给 SONGJIAN_SNAPSHOT 指定仓库外一个不存在的受保护目录。先自行暂停所有写入和后台任务，再设 SONGJIAN_WRITES_PAUSED=1。脚本只检查这个声明，不会主动拦截写入。以下命令按需单独运行。

    node cloud.mjs backup --remote
    node cloud.mjs upgrade --remote
    node cloud.mjs rollback --remote

备份包括 D1 导出、经 rclone 核对的对象、源码 ZIP 和 SHA-256 清单。加密保管，另存密钥和隧道配置。升级前将 SONGJIAN_SOURCE_ARCHIVE 指向新版。升级和回滚都会先备份。回滚仅部署上一成功版本，需确认旧代码兼容当前数据库并设置 SONGJIAN_SCHEMA_COMPATIBLE=1。部分部署失败时保持停写，核对两个 Worker 版本和迁移状态，修复后重试。验证登录、空间隔离和附件后恢复写入，清除停写声明。

## 异地恢复

在全新目录使用原站主邮箱和可信快照，设置 SONGJIAN_SNAPSHOT 为已有快照，SONGJIAN_DOMAIN 与 SONGJIAN_RECOVERY_DOMAIN 均为新的恢复域名，配置上述账号与 rclone。运行 node cloud.mjs restore --remote。恢复会创建新资源并清除网站登录会话。重新设置密钥、访问策略并验证数据后再决定是否切换流量。

## 静态演示

下载后打开 demo/public/index.html。需要独立发布时，在安装依赖后的 site 目录执行 npx wrangler deploy --config ../demo/wrangler.jsonc --name 自选英文名称。演示只含合成数据，刷新即重置，不需要生产绑定。
