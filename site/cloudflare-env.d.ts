declare namespace Cloudflare {
  interface Env {
    AVIATIONSTACK_API_KEY?: string;
    OPEN_GYM?: Fetcher;
    PHOTO_EDITOR_OPENAI_API_KEY?: string;
    PHOTO_STYLE_CODEX_TOKEN_SHA256?: string;
    PHOTO_EDITOR_LIMIT?: { limit(options:{key:string}):Promise<{success:boolean}> };
    DB?: D1Database;
    BUCKET?: R2Bucket;
    BRIDGE_TOKEN_SHA256?: string;
    FOOD_LABEL_TOKEN_SHA256?: string;
    PHOTO_STORAGE_SECRET?: string;
    VIDEO_STORAGE_SECRET?: string;
    TASK_NOTIFY_ORIGIN?: string;
    TASK_NOTIFY_SECRET?: string;
    ACCESS_TEAM_DOMAIN?: string;
    ACCESS_AUD?: string;
    PRIVATE_SPACE_MEMBERS?: string;
    AUTH_DB?: D1Database;
    SHARED_FOOD_DB?: D1Database;
    PASSWORD_HASHER?: DurableObjectNamespace<import('./lib/password-hasher').PasswordHasher>;
    WEBSITE_AUTH_ENABLED?: string;
    SONGJIAN_OWNER_EMAIL?: string;
    SONGJIAN_SITE_URL?: string;
    SONGJIAN_LOCAL_HTTP?: string;
  }
}

