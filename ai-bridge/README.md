# 松间 AI 中转

将本目录的 `.env.example` 复制为 `.env`，选择一个提供方并填入模型。中转需要 Node.js 22.13 或更高版本，无运行时 npm 依赖。

| `AI_PROVIDER` | 认证与模型 |
| --- | --- |
| `openai` | OpenAI API 密钥及 Chat Completions 模型 |
| `anthropic` | Anthropic API 密钥及 Claude Messages 模型 |
| `gemini` | Gemini API 密钥及 Gemini 模型，使用官方 OpenAI 兼容接口 |
| `openai-compatible` | 服务的 API 密钥、模型及 `AI_BASE_URL`，例如自建兼容端点 |
| `ollama` | 本地 Ollama 模型，默认 `http://127.0.0.1:11434/v1` |
| `codex` | 已登录的官方 Codex CLI 与该账号可用模型 |
| `claude-code` | 已登录的官方 Claude Code CLI 与该账号可用模型 |

API 模式按模型能力设置 `AI_IMAGES=true` 后开放助手附件。CLI 模式提供文本，采用独立的 CLI 配置目录。申领的任务仍由站点绑定到对应空间。

## 运行方式

网站和数据库在 Cloudflare 运行。订阅客户端、API 和本地模型都由独立 Node.js 中转领取并处理助手任务。希望随时响应时，请让一台能运行所选客户端的电脑或服务器保持联网、避免休眠，并持续运行 `npm start`。不要求另购服务器。中转离线时普通记录功能仍可使用，依赖模型的请求可能超时。本机备用 API 也由该进程调用。助手问答、附件、联网检索、旅行草稿与官方实时语音可以单独启用 [Cloudflare 直连与预算](../docs/API-COSTS.md)。私人语音接收端需另行部署。

## 站点连接

运行以下命令，在操作员终端生成一组随机桥接凭据：

```sh
node -e "const c=require('node:crypto'),t=c.randomBytes(32).toString('base64url'); console.log('token:',t);console.log('sha256:',c.createHash('sha256').update(t).digest('hex'))"
```

将原始 token 写入中转的 `SONGJIAN_BRIDGE_TOKEN`，将 SHA-256 写入站点的 `BRIDGE_TOKEN_SHA256`。本地使用 `site/.dev.vars`，远程运行时使用 Worker secret。重启站点并填入中转的 `SONGJIAN_SITE_URL`。

```sh
npm start -- --check-config
npm start
```

用 `npm start -- --probe` 可向主提供方发送一条合成请求，确认凭据和模型可用。它会实际调用模型。执行 `npm test` 仅使用本地测试服务和合成数据。

## 订阅客户端

将 `AI_CLI_CONFIG_DIR` 设为一个专用绝对目录。登录时，Codex 使用同一目录作为 `CODEX_HOME` 执行 `codex login`，Claude Code 使用同一目录作为 `CLAUDE_CONFIG_DIR` 执行 `claude auth login`。Windows 可在 `AI_CLI_PATH` 指定官方原生 `.exe` 的绝对路径。客户端及凭据由操作员自行安装和持有。

中转调用官方非交互命令。在本机空目录运行，限制工具、MCP 和会话持久化。使用 Claude Code 的自托管者需遵守自己的订阅和 [Claude Code 接入条款](https://code.claude.com/docs/en/legal-and-compliance)。使用说明见 [Codex 非交互模式](https://developers.openai.com/codex/noninteractive) 与 [Claude Code CLI](https://code.claude.com/docs/en/cli-reference)。

如需订阅配额耗尽后使用 API，可显式配置 `AI_FALLBACK_PROVIDER`、`AI_FALLBACK_MODEL`，以及所选 API 的密钥与地址。只有识别到官方客户端的配额信号时会发出一次备用请求。备用请求按该 API 账户计费，普通 429、超时与授权失败会保留为错误。配额识别采用 [Codex 终止事件](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/error.rs) 和 [Claude 的 credits_required 事件](https://code.claude.com/docs/en/agent-sdk/typescript#sdkratelimitevent)。

## 订阅中转快速配置

在 ai-bridge 目录使用 Node 24，先安装选定的官方 CLI。将 MODEL 换成可用模型名，将网址换成自己的站点。也可将 codex 换成 claude-code。

    node setup.mjs init codex MODEL https://example.org
    node setup.mjs login
    node setup.mjs doctor
    node setup.mjs enable

初始化会创建本地 .env 并输出需要写入主站 Worker Secret 的 BRIDGE_TOKEN_SHA256。不要公开 .env。登录使用独立配置目录。enable 安装当前用户的启动任务，支持 Windows、macOS 和使用 systemd 的 Linux。运行 node setup.mjs disable 可取消。订阅模式需要保持中转设备在线，API 直连无需这台设备。

## 可选私人语音

自行安装 [whisper.cpp](https://github.com/ggml-org/whisper.cpp/tree/master/examples/server) 和有使用权的多语言模型。启动 whisper-server 并仅监听 127.0.0.1:8080。可用 WHISPER_URL 指定本机其他端口的 /inference。模型不随源码分发。

用 node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))" 生成独立的 VOICE_SECRET，分别配置为语音进程环境变量与主站 Worker Secret。运行 node --env-file-if-exists=.env src/voice.mjs，将专用 HTTPS 隧道指向 127.0.0.1:8791，主站 PRIVATE_VOICE_ORIGIN 填该 HTTPS 源地址。保持系统时钟同步。只公开签名接收端，不公开模型端口。该进程需单独常驻。
