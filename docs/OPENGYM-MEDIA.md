# openGym 可选动作素材

松间不提供 Gym visual 图片、动画、镜像或自动下载。没有素材也能记录和同步训练。上游[第三方声明](../site/integrations/open-gym/upstream/NOTICE.md)区分了动作文字和媒体。松间另有 Workout Guide 示意图，其来源见[署名文件](../site/public/training/workout-guide/ATTRIBUTION.md)。

## 自行获取

1. 访问 [Gym visual 官方网站](https://gymvisual.com/)，按动作英文名检索所需图片或动画。也可使用自己制作的素材。
2. 向素材方说明网站用途、访问范围和托管方式，确认授权允许在该环境展示以及所需格式转换。按供应方提供的交付方式下载，保留授权和署名要求。没有相应许可就跳过，不要从 openGym 仓库、安装包或其他站点提取或盗链。
3. 先完成松间构建，在浏览器开发者工具的网络面板中筛选 exercise-media，打开一个动作，查看当前版本请求的准确文件名。供应商编号未必与 openGym 编号一致，请逐项核对动作与人物版本。
4. 如果许可允许公开静态托管，在独立部署副本构建完成后，将文件放入下列路径。也可在同域静态服务映射对应 URL。不要把受限素材放入公开目录。

| 类型 | 浏览器默认请求 | 部署构建目录 |
| --- | --- | --- |
| 静态图 | /open-gym/exercise-media/still/文件名.webp | site/dist/client/open-gym/exercise-media/still/ |
| 动画 | /open-gym/exercise-media/clip/文件名.mp4 | site/dist/client/open-gym/exercise-media/clip/ |

刷新动作详情，确认请求成功且画面正确。路径取自上游 frontend/src/lib/exercises.js。重新构建会重建输出目录，使用独立托管时可避免反复拷贝。自动部署命令会重新构建，请勿依赖手动写入的旧产物。素材始终保存在源码仓库和对应源码 ZIP 之外。
