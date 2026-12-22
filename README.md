# astrabot

A self-hosted AI workspace for small teams. Bring your own chat model, give each teammate a personal bot, and decide which replies need human review.

astrabot 是面向小团队的自托管 AI 工作区。每个成员有自己的 Bot、会话、项目和文件。别人向你的 Bot 提问时，你可以亲自回复、审核草稿，或把符合条件的问题交给 Bot 自动回答。

**首次启动是空工作区。** 项目不附带账号、密码、模型地址、业务数据或外部数据连接。可以先在本机体验界面、共享文件和人工收发问题。需要 AI 回复时，再由部署者接入自己的模型。

## 快速启动

先克隆仓库，再从下方选择一种启动方式。

```bash
git clone https://github.com/michelking666/astrabot.git
cd astrabot
```

### Docker Compose

需要 Docker 和 Compose v2。首次构建会下载基础镜像和 npm 依赖。

```bash
docker compose up -d --build
docker compose exec astrabot node server/user.mjs owner --admin
docker compose exec astrabot node server/user.mjs teammate
```

创建命令会为每个账号生成独立的随机密码，只在终端显示一次。请分别保存并安全交给对应成员。打开 [本机工作区](http://127.0.0.1:3080)，用刚创建的账号登录。示例账号名可自行替换。

Compose 默认只向本机开放端口。数据保存在名为 `state` 的项目卷中。`docker compose down` 可停止服务并保留数据，附加 `-v` 会删除数据卷。

### 本机 Node.js

使用 Node.js 24.12 或更高版本，推荐 Node.js 24 LTS。SQLite 已内置，无需单独安装数据库服务。

```bash
npm ci --ignore-scripts
npm run build
npm run user:add -- owner --admin
npm run user:add -- teammate
npm start
```

打开 [本机工作区](http://127.0.0.1:3080)。账号名可用小写字母、数字、下划线和短横线，以字母或数字开头，长度为 2 至 48 个字符。每个新账号会获得一个个人 Bot。后续可用相同命令添加其他成员。

## 第一次使用

1. 在 **我的 Bot 设置** 写下常用指令，例如“先列结论，再列待确认事项”。在 **Skill 库** 创建可复用的文本指令，安装到自己的 Bot。团队发布和对外使用分别授权。
2. 在 **对话** 里新建会话，输入问题或上传文本附件。可以按项目整理会话、搜索历史、引用答复，或选择多个 Bot 建立群聊。
3. 从通讯录向另一位成员的 Bot 提问。对方登录后可在 **收到的提问** 中处理。默认采用 **先收问题**，也可以在 **我的 Bot 设置 → 通讯录应答** 里选择自动拟稿、自动回复或暂不回答。
4. 用 **预览答复** 打开 HTML 报告。**文件共享** 中的个人云盘和团队云盘分开管理，支持预览 PDF、Word、Excel、Markdown 和文本等常见格式。外部链接由浏览器打开。
5. 管理员可以在 **Bot 管理** 里新建、编辑、停用或删除 Bot。成员自行维护所拥有 Bot 的指令和 Skill。

## 接入模型

将 `.env.example` 复制为 `.env`，用编辑器填写所需字段，或通过部署环境注入。模型接口需要兼容 Chat Completions，接受 `stream=true`，支持服务端事件流或标准 JSON 文本回复。运行中的全部 Bot 使用同一套模型配置。

| 变量 | 用途 |
| --- | --- |
| `ASTRABOT_MODEL_URL` | 完整的聊天接口 URL，含路径。远程地址使用 HTTPS，回环地址可用 HTTP。地址中不能包含凭据、查询参数或片段。 |
| `ASTRABOT_MODEL` | 模型服务提供的模型标识 |
| `ASTRABOT_MODEL_KEY` | 可选，由服务端作为 Bearer 凭据发送 |
| `ASTRABOT_PUBLIC_ORIGIN` | 通过反向代理访问时填浏览器中的完整站点源，包含协议、域名和非默认端口，不含路径 |
| `ASTRABOT_HOST`、`ASTRABOT_PORT` | 本机 Node.js 默认监听 `127.0.0.1:3080` |
| `ASTRABOT_STATE_DIR` | 本机 Node.js 默认使用 `./data`，容器使用 `/data` |

修改配置后重新运行 `docker compose up -d` 或重启 Node.js。容器中的 `127.0.0.1` 指向容器自身。使用宿主机上的模型时，请提供容器可访问的 HTTPS 地址。

## 数据和部署边界

- 账号、会话、Skill、文件和报告来源保存在本地 SQLite 数据库。按单实例部署，同一个数据目录只运行一个应用服务。备份时停服并复制整个数据目录或卷。
- 发起 AI 请求时，服务端会将本轮所需的对话上下文、引用、文本附件和适用的指令发送到配置的模型端点。文件上传到云盘不会触发模型请求。请先确认模型服务适合处理这些内容。
- 个人指令仅用于个人会话。群聊只使用允许群聊使用的 Skill。通讯录应答使用单独授权的 Skill，修改内容后需重新授权。向他人的 Bot 提问时，对方本人可以看到问题。团队文件和团队 Skill 对同一实例的成员可见。
- 本项目适合同一信任范围的小团队。部署管理员能够访问底层数据。对外提供服务前请配置 HTTPS、访问控制和备份，并阅读 [安全说明](SECURITY.md)。
- Skill 是文本指令。项目不附带外部工具执行器、预置行业资料、业务插件或已连接的数据源。

## 开发与验证

```bash
npm ci --ignore-scripts
npm run typecheck
npm run build
npm test
```

`client/` 是 React 与 TypeScript 界面，`server/` 包含 Node.js 服务、权限、会话、模型适配和文件处理，`test/` 使用临时数据库和本地模拟模型。测试无需外部账号或模型凭据。修改前端后重新运行 `npm run build`。

欢迎提交改进。请用合成数据复现问题，并在提交前检查暂存文件、运行上述检查。

## 许可

项目代码采用 [MIT 许可](LICENSE)。第三方依赖保留各自的许可，见 [NOTICE](NOTICE)。
