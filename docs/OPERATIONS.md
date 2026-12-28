# 松间自托管运维

[自动部署、扩容和恢复](DEPLOY.md)

## 本机

从仓库根目录运行 `node manage.mjs install` 安装两套锁定依赖。首次试用运行 `node manage.mjs demo`。演示仅监听 127.0.0.1，使用空白数据库和随机密码，不配置 AI。需要保留数据时请保存密码，停止后在仓库根目录运行 `node manage.mjs restart`。不要在持续集成日志中运行 demo。

先正常关闭 Vite 和 Wrangler，在仓库外选择仅自己可读的父目录，快照子目录由命令创建。快照包含本地模拟的 D1、R2、会话和其他持久状态。它包含私人数据，须加密保管。另行保管 .dev.vars、资源绑定配置及对应版本源码。校验和用于识别传输损坏，恢复时只使用可信备份。

```sh
node manage.mjs backup ../snapshot-01
node manage.mjs upgrade ../before-upgrade-02
node manage.mjs restore ../snapshot-01
```

三条命令独立使用。升级前先切到目标版本，安装锁定依赖，保留原绑定和本地状态。upgrade 先备份，再依次应用所有 D1 迁移。restore 仅在没有 .wrangler/state 的新副本中执行，按备份时的版本和配置启动，核对登录、日记、附件和训练。回退时保留失败现场，切换到已验证的恢复副本。

## 独立云端实例

1. 在未填入任何私人配置的干净提交执行 `node audit.mjs` 和 `git archive --format=zip --prefix=SongJian/ -o ../SongJian-alpha.zip HEAD`。单独保存 ZIP，确保与部署代码对应。
2. 按 [绑定表](SELF-HOSTING.md) 准备自己的 D1 和 R2，在不含 .dev.vars、.env 和本地模拟状态的专用部署副本填写两份 Wrangler 配置。不要提交该副本。主站 vars 增加 SONGJIAN_OWNER_EMAIL 和 SONGJIAN_SITE_URL，后者为 HTTPS 来源。主站 routes 使用自定义域名，例如 `[{"pattern":"journal.example.org","custom_domain":true}]`。同步 Worker 保持私有。首次配置时用独立测试域名。
3. 可选注册需配置 Access 邮箱验证，仅保护 /signin 回调。在两个 Worker 预配相同的 SPACE_INVITE_01_DB 和 SPACE_INVITE_01_BUCKET，分别使用新的 D1 和私有 R2。主站该库 migrations_dir 为 drizzle。同步端 OPEN_GYM_SPACES 的 JSON 添加 invite-01，参照 owner 的 database 和 bucket 填写绑定名。按两位编号重复。每个邀请码对应一个预留空间，验证邀请码用后失效、撤销和成员停用。没有空位时需增加资源。
4. 在已认证的终端设置 SONGJIAN_PUBLIC_RELEASE=1 和 SONGJIAN_SOURCE_ARCHIVE 为 ZIP 绝对路径，运行 `node manage.mjs deploy --remote`。此操作会迁移远程数据库并依次发布两个 Worker，可能产生费用。首次部署后按自托管说明初始化站主。验证账号隔离、共享库、附件与双会话同步。
5. 远端升级前暂停写入，对每个 D1 执行 `npx wrangler d1 export DB --remote --output ../owner.sql`，逐一替换绑定和文件名。用已配置的 S3 兼容工具逐桶复制 R2 到独立存储，核对对象数量和校验和。恢复到新资源，用 `npx wrangler d1 execute DB --remote --file ../owner.sql` 逐库导入，逐桶恢复并在测试域名核验后再切换。保留旧资源和旧 Worker 版本。云端导出与恢复未在真实账户验证，本地快照命令不能备份云端。

## 可选服务

助手使用 [自行配置的模型](../ai-bridge/README.md)。[助手与官方语音直连](API-COSTS.md)。[私人语音服务配置](../ai-bridge/README.md)。在「我的空间」的「外观与交互」下切换五套主题。减少动效可单独设置。
