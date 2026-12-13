# v0.1-alpha openGym 发布准备（未批准发布）

首发范围：保留 openGym 同步。本文件是候选版的内部验收记录，不是许可证授予，本机测试结果见 [验收记录](VALIDATION.md)。

## 已核实的许可证边界

- 上游固定为 openGym 1.4.4，提交 `4171d3cefa946cfa032b0b28f74cea85a2e28a7b`。保留 `site/integrations/open-gym/upstream/` 内的 LICENSE、NOTICE 和版本记录。
- 私有同步处理器 `site/lib/open-gym/server.mjs` 直接导入上游 `api/sync-stamps.js`，不能当作单纯的 HTTP 调用。主站 `site/lib/assistant-fitness-server.ts` 又直接导入该处理器及上游中文动作名。因此，当前候选版不能按“主站与上游代码完全隔离”的假设发布。
- 站主已选定 GNU AGPL v3 用于松间自有代码。保留 openGym 的独立许可证、版权及修改声明。
- 准备发布时，给使用该组合服务的用户提供获取与运行版本对应源码的清晰入口；源码材料需含修改、构建与安装所需文件，不含私钥、生产配置或数据。保留原来的版权和修改声明。参考 [AGPL v3 第 1、5、13 节](https://opensource.org/license/agpl-3-0)。
- Gym visual 图片和动画不按代码许可证发放。核清固定版本的素材条款前，不放入公开仓库、发行包或镜像；商业托管尤其不要按免费非商业使用来推定。上游 NOTICE 的 Exercise text 一节说明了动作文字和翻译的来源。另见[可选素材说明](OPENGYM-MEDIA.md)及[其他第三方声明](../THIRD_PARTY_NOTICES.md)。

## 不可跳过的首发验收

- [x] 已提供独立同步 Worker、OPEN_GYM 服务绑定与本地单空间示例。
- [ ] 选择有权分发的训练页面构建路径与素材；需要浏览器或手机同步时，明确写出需要的客户端、构建步骤和首发支持范围。
- [x] 已在本机空库使用合成账号验证双会话读写和快照恢复。真实 HTTPS 配对与手机端同步仍待验证。
- [ ] 确认许可证和对应源码入口，检查最终仓库与 Release 附件的凭据、私人数据、生产配置和非公开素材；只从干净候选树建仓，不带生产历史。
- [ ] 在测试环境验收完成后，由所有者单独确认是否以及在哪里公开。

验证入口：`cd site` 后运行 `node --test lib/open-gym/server.test.mjs`。CI 已纳入此测试。
