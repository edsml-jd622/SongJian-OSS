# 贡献指南

站点与中转可以独立测试。在站点改动中使用本地 D1 与 R2 和合成数据。数据库变更按目标数据库分别放在 `site/drizzle/`、`site/auth-migrations/` 或 `site/shared-food-migrations/`，由编号迁移应用。

```sh
npm test --prefix ai-bridge
npm run typecheck --prefix site
npm run build --prefix site
```

提交 AI 提供方改动时，为认证格式、响应结构和失败行为提供合成样例。添加外部资源时记录来源和许可。仓库中只保留配置模板，个人数据、会话与凭据保存在各自运行环境。
