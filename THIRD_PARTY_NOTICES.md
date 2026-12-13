# 第三方来源

松间自有代码采用 GNU AGPL v3。openGym 的动作文字、翻译与肌肉图路径来源见其 NOTICE 中的 Exercise text 和 Body diagram geometry。Gym visual 图片及动画不分发，见[获取与安装指导](docs/OPENGYM-MEDIA.md)。

- `site/integrations/open-gym/upstream/` 保留了浏览器客户端源码、同步逻辑和中文动作名称所需的上游文件（不包含 Gym visual 图像或动画，也不包含原生 App 包），以及 openGym 的 [AGPL v3 许可证](site/integrations/open-gym/upstream/LICENSE)、[第三方声明](site/integrations/open-gym/upstream/NOTICE.md) 和 [上游版本记录](site/integrations/open-gym/upstream.json)。
- 地图边界来自 [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/)，项目按国家代码整理并压缩坐标。
- 城市资料来自 [GeoNames](https://www.geonames.org/export/)，保留其署名要求。项目筛选城市并合并中文别名，导入脚本位于 `site/scripts/prepare-travel-geography.mjs`。
- 静态健身动作示意来自 Workout Guide / Bryl Lim 和 Everkinetic，采用 CC BY-SA 4.0。来源、改动和许可证见 [Workout Guide 署名](site/public/training/workout-guide/ATTRIBUTION.md)。
- OCR 运行库和语言数据由锁定的 npm 包在构建时生成。生成目录随附 Tesseract 与运行库许可证。
- 其他 npm 依赖以 `site/package-lock.json` 锁定，依赖包随附的许可证适用。

## Food catalogue and barcode reader

See [food sources and attribution](site/public/food-sources.txt). The TFDA open dataset is adapted under the Taiwan Government Open Data License 1.0. USDA FoodData Central SR Legacy is CC0. Chinese aliases, normalized amounts, search keys and derived recipes are local additions. Open Food Facts (ODbL) is queried per barcode and is not bundled as a database. Camera images are decoded on device. Only the barcode goes to the site for lookup.

The browser reader bundles @zxing/library 0.21.3 ([Apache 2.0](site/public/food-scan-LICENSE.txt)) and ts-custom-error ([MIT](site/public/food-scan-error-LICENSE.txt)). Keep these notices with the distributed assets.

## 2026-12-19 · Local dependency changes

松间沿用 openGym 1.4.4，来源见 [上游记录](site/integrations/open-gym/upstream.json)。本次仅更新其前端依赖清单和锁文件，保留上游代码、署名和许可。主站单独更新 React、Vinext、Vite、Cloudflare 工具，Satori 仅覆盖 fflate 至同系列的 0.7.5。数据库迁移继续由 Wrangler 执行，移除未使用的 drizzle-kit。

SongJian retains the openGym 1.4.4 source, credits and licenses. This revision changes its frontend dependency manifest and lockfile for Vite 8.4.4, happy-dom 21.0.4, Capacitor 8.7.1 and transitive patches. See [upstream notices](site/integrations/open-gym/upstream/NOTICE.md). The site updates its React and Worker build toolchain separately. Its scoped Satori override uses fflate 0.7.5.
