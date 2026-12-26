# 数据去向与共享边界

[English](#english) · [返回首页](../README.md)

邀请家人前，请说明谁管理服务器、哪些功能会联网，以及备份保存多久。独立空间隔离普通成员的访问。能管理数据库、存储桶或备份的人仍可能读取其中的记录。

| 使用方式 | 数据去向 |
| --- | --- |
| 离线交互演示 | 打开下载包里的 demo/public/index.html。页面使用虚构记录，刷新后重置。 |
| 本地完整演示 | 记录保存在本机模拟环境中。浏览器也可能保存偏好和未同步的改动。停服不会删除记录。 |
| 自托管站点 | 账号和共享食物分别使用独立数据库。每个私人空间有自己的 D1 和 R2。将食物加入共享库前，请检查名称、备注和图片。 |
| 邀请与登录 | 邮箱验证服务处理用于验证的邮箱。站点保存账号、验证状态、密码散列和会话等信息。退出登录不会删除账号或备份。 |

## 哪些操作可能联系其他服务

- **查询食品**　条码在设备上识别。查询时站点把条码发给 Open Food Facts。
- **地图、旅行和文娱**　查看地图会请求外部地图资源。查询交通班次、航班或文娱资料时，相关地点、日期、航班号或搜索词可能发往对应服务。汇率查询会发送币种等查询参数。打开第三方图片、视频或链接时，对方可能看到设备的 IP 地址。
- **AI、语音和推送**　基础记录无需模型。启用后，按具体功能，消息、相关记录、文件、音频或通知内容可能经过站主配置的中转或提供方。请先核对提供方、日志和保留设置，避免拿真实隐私资料试运行。

## 备份与反馈

快照可能包含私人记录、附件和有效会话。加密保管快照，另存配置与密钥。不要把备份、.dev.vars、令牌、带参数的邀请链接、原始账单或未打码截图放到仓库或公开问题中。报告问题时请用虚构数据复现。参见[运维指引](OPERATIONS.md)和[安全反馈](../SECURITY.md)。

## English

[Back to the project](../README.en.md)

Before inviting others, explain who operates the server, which features contact other services and how long backups are retained. Separate spaces restrict access between members. Operators with access to databases, buckets or backups may still be able to read records.

| Mode | Where information goes |
| --- | --- |
| Offline sample | Open demo/public/index.html from the download. Fictional entries reset on refresh. |
| Full local demo | Records remain in the local emulator after shutdown. Browsers can also retain preferences and unsynced changes. |
| Hosted site | Authentication and shared foods use separate databases. Each private space has its own D1 database and R2 bucket. Review names, notes and images before sharing food entries. |
| Invitations and login | The verification service processes the email address. The site stores account details, verification status, password hashes and sessions. Signing out leaves the account and backups in place. |

### External requests

- **Food lookup** · Barcode recognition runs on the device. A lookup sends the barcode to Open Food Facts.
- **Maps, travel and media** · Maps request external resources. Transit, flight and media searches may send places, dates, flight numbers or search terms to the relevant services. Rate lookups send currency parameters. External images, videos and links may expose the device IP address to their hosts.
- **AI, voice and push** · Basic logging works without a model. Depending on the features enabled, messages, relevant records, files, audio or notifications may pass through the operator's bridge or configured providers. Check logging and retention before using personal data.

### Backups and support

Snapshots can contain personal records, attachments and active sessions. Encrypt backups and keep configuration and secrets separately. Keep snapshots, .dev.vars, tokens, invitation links with query strings, raw statements and unredacted screenshots out of repositories and public issues. Reproduce problems with synthetic data. See [deployment and recovery](DEPLOY.en.md) and [security reporting](../SECURITY.md).
