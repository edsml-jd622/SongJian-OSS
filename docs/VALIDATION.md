# 2026-12-13 本机候选版验收

Windows、Node.js 24、Wrangler 本地模拟环境，全部使用合成数据。没有使用线上账号或生产密钥。

| 检查 | 本机结果 |
| --- | --- |
| npm ci、类型检查、Vite 生产构建 | 通过 |
| 中转测试和站点单元测试 | 首轮 7 + 31 通过，后续扩展见下文 |
| SQLite 和 Wrangler 迁移 | 业务 37、认证 4、共享食物 3 |
| 注册回调 | 用模拟的已验证身份检查邀请、重复兑换与空间分配，未调用真实邮件服务 |
| 空库升级与恢复 | 再次迁移无待执行项。恢复后用两个会话登录、写训练与早餐、跨会话读取 |
| 带记录的快照 | 恢复到新目录，训练与早餐各 1 条，数据库完整性通过 |
| 身份与助手 | 匿名访问、模拟模型队列、无效中转令牌、登出后访问检查通过 |
| 页面宽度 | Chromium 与 WebKit 检查总览、饮食、日记，320、390、430、670 和 1280 像素，30 项无页面横向溢出 |

截图与短片展示合成记录，演示页为离线截图切换。实际运行请按首页说明安装。源码扫描仅覆盖文件名和常见凭据特征，不能代替人工复核。

## 补充检查

本轮 55 项测试通过，含部署配置、容量边界、API 费用、模拟搜索和附件、签名语音接收、语言与空间隔离。37 个业务迁移、4 个身份迁移和 3 个共享食物迁移通过。demo/public 为独立交互演示，Chromium 和 WebKit 在 320、390、430、1280 像素下验证新增、重置和切换语言。上述测试没有创建云资源或调用付费模型。

## 发行前本地检查

- 离线模拟 Cloudflare、Wrangler 和 rclone，检查初始化、扩容时保留原绑定、停写检查、升级、代码回滚、独立恢复与拒绝损坏快照。此测试不创建云资源。
- 主站、openGym 同步 Worker 和独立演示通过 Wrangler dry-run。静态演示在两个浏览器中检查双语新增、长文本编辑、删除、重置和无外部网络请求。
- 使用 verify-release.py 对照 Git 提交逐个验证源码包，检查文件内容、缺失、重复和额外条目。校验值用于核对文件，不能证明发布者身份。

## 仍待核实

- 真实云端部署、HTTPS 邮箱回调、跨空间隔离、远程 D1 与对象存储恢复。
- iPhone 配对与解绑、推送、外部语音接收端、真实模型和付费服务。
- 公开前复核第三方声明和最终发行文件。账户和仓库设置仅在公开前配置。

## rclone 本地复验 / Local rclone check

将 SONGJIAN_TEST_RCLONE 设为可信 rclone 可执行文件的绝对路径，再运行 `node --test cloud-lifecycle.test.mjs`。测试只使用临时本地目录，不连接 R2。

Set SONGJIAN_TEST_RCLONE to the absolute path of a trusted rclone executable, then run `node --test cloud-lifecycle.test.mjs`. This exercises copy and download checks against a temporary local alias. Cloudflare remains simulated.
