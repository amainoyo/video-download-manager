# 在线视频下载管理器 (Online Video Download Manager)

一个功能完整、界面现代的在线视频下载管理 Web 应用。支持 YouTube / Bilibili / Vimeo / X / TikTok / Instagram 等公开视频平台，提供可视化的任务队列、并发控制、实时进度、断点恢复、Dashboard 统计与设置中心。

> **当前版本：v1.2.0**（[版本历史](#-版本历史)）

> ⚠️ **合规声明**：本项目仅处理用户拥有下载权限或已获授权的**公开**视频资源。不会绕过 DRM、付费墙、登录限制或任何平台安全机制。对无法下载的内容会返回清晰的错误提示。

---

## ✨ 主要特性

- 🎯 **多平台支持**：YouTube、Bilibili、Vimeo、X (Twitter)、TikTok、Instagram
- 📋 **可视化队列**：实时任务列表，按状态筛选，进度/速度/剩余时间一目了然
- ⚡ **并发控制**：默认 3 个并发任务，支持 1/2/3/5/10 切换
- 🔁 **任务恢复**：服务重启 / 浏览器刷新后自动恢复 `Waiting` / `Paused` 任务
- 📊 **数据 Dashboard**：今日统计、累计下载量、各平台分布、最近 30 天下载趋势图（悬停显示日期/数量/体积）
- 📄 **列表分页**：下载任务与历史记录每页 10 条，筛选自动回首页
- 🕘 **下载历史**：按标题/URL/平台/状态检索与清理
- 🌗 **主题切换**：Light / Dark / 跟随系统
- 📱 **响应式**：桌面、平板、手机三档自适应布局
- 🐳 **Docker 部署**：一键 `docker compose up -d` 上线
- 🛡️ **稳健错误处理**：URL 不合法、网络中断、磁盘空间不足、平台不支持等场景都有明确错误码与提示

---

## 🧱 技术栈

| 模块 | 技术 |
| --- | --- |
| 前端 | React 18 · TypeScript · Vite · Tailwind CSS · React Router |
| 后端 | Node.js · TypeScript · Express · Server-Sent Events |
| 数据库 | SQLite (via `sql.js`，纯 JS/WASM，无需原生编译) |
| 下载引擎 | [yt-dlp](https://github.com/yt-dlp/yt-dlp) + ffmpeg |
| 容器化 | Docker · Docker Compose |

---

## 📁 目录结构

```
video-download-manager/
├── backend/                # 后端服务
│   ├── src/
│   │   ├── index.ts        # 入口
│   │   ├── routes/         # API 路由（tasks / dashboard / settings / events）
│   │   ├── services/       # database / platformDetector / videoService /
│   │   │                   # downloadManager / dashboard
│   │   └── types/          # 公共类型
│   ├── data/               # SQLite 数据库文件（运行时生成）
│   ├── downloads/          # 下载文件存放目录（运行时生成）
│   ├── test-e2e.ps1        # 自动化接口测试
│   ├── test-stress.ps1     # 压力测试
│   └── package.json
├── frontend/               # 前端 SPA
│   ├── src/
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   ├── api.ts          # 后端 API 客户端 + SSE 订阅
│   │   ├── components/     # Layout / StatusBadge / ProgressBar / Modal / Toast / Pagination
│   │   ├── pages/          # Home / Downloads / History / Dashboard / Settings
│   │   ├── hooks/          # useTasks / useSettings / useTheme / useToast
│   │   ├── lib/utils.ts    # 平台名称/颜色、字节/时长/速度格式化
│   │   └── types.ts
│   ├── public/favicon.svg
│   ├── index.html
│   └── package.json
├── screenshots/            # 测试截图输出目录（本地生成，不入库）
├── test-ui.cjs             # UI 端到端测试（Playwright）
├── Dockerfile              # 多阶段构建（前端 + 后端 + yt-dlp + ffmpeg）
├── docker-compose.yml
├── docker-entrypoint.sh
├── DOCKER.md               # Docker 部署完整手册
├── .dockerignore
└── README.md
```

---

## 🚀 快速开始

### 方式一：本地开发（推荐）

#### 前置依赖

- Node.js >= 18（已在 20/22/24 上验证）
- npm >= 9
- yt-dlp（用于实际下载；可选，缺失时无法访问真实视频平台）
- ffmpeg（可选，用于合并视频/音频流）

安装 yt-dlp：

```bash
# macOS
brew install yt-dlp ffmpeg

# Windows (scoop)
scoop install yt-dlp ffmpeg

# pip
pip install -U yt-dlp
```

#### 启动

```bash
# 1. 安装依赖
npm run install:all

# 2. 同时启动后端 (4000) 和前端开发服务器 (5173)
npm run dev
```

访问：
- 前端开发地址：[http://localhost:5173](http://localhost:5173)
- 后端 API：[http://localhost:4000](http://localhost:4000)
- 健康检查：[http://localhost:4000/health](http://localhost:4000/health)

### 方式二：本地生产模式

```bash
# 构建
npm run build

# 仅启动后端（后端会自动托管前端的构建产物）
npm start
```

访问：[http://localhost:4000](http://localhost:4000)

### 方式三：Docker 部署

```bash
docker compose up -d
```

镜像内已包含 Node 20、yt-dlp、ffmpeg。数据与下载文件通过命名卷持久化。

📖 **完整部署手册**（配置项全解 / 代理配置 / 反向代理 / 备份恢复 / FAQ）见 → **[DOCKER.md](DOCKER.md)**

---

## ⚙️ 环境变量

后端通过 `backend/.env` 或容器环境变量配置：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `4000` | HTTP 监听端口 |
| `HOST` | `127.0.0.1` | 监听地址（默认仅本机；局域网/Docker 设为 `0.0.0.0`） |
| `AUTH_TOKEN` | -（关闭） | 设置后所有 `/api` 请求须携带 `Authorization: Bearer <token>`（SSE 用 `?token=`） |
| `NODE_ENV` | `development` | 运行环境（`production` 时 500 响应不返回内部错误细节） |
| `DATABASE_PATH` | `./data/app.db` | SQLite 数据库文件路径 |
| `DOWNLOAD_DIR` | `./downloads` | 下载文件保存目录 |
| `MAX_CONCURRENT` | `3` | 默认最大并发任务数 |
| `MAX_DOWNLOAD_SPEED` | `0` | 单任务限速（字节/秒，0=不限速） |
| `REQUEST_TIMEOUT` | `30000` | 解析请求超时（毫秒，实际下限 10s/上限 120s） |
| `RETRY_ATTEMPTS` | `3` | yt-dlp 重试次数 |
| `PROXY_URL` | -（不用代理） | 网络代理初始值（http/https/socks4/socks5），之后可在设置页修改 |
| `CORS_ORIGIN` | `*` | 允许的前端来源 |
| `YTDLP_PATH` | - | 自定义 yt-dlp 可执行路径 |
| `PYTHON_PATH` | `python` | yt-dlp 无法直接启动时回退用 `python -m yt_dlp` |

模拟模式（用于无外网环境的演示/测试）：

| 变量 | 用途 |
| --- | --- |
| `SIMULATE_PARSE=1` | 跳过真实 yt-dlp 调用，返回固定示例元数据 |
| `SIMULATE_DOWNLOADS=1` | 不调用 yt-dlp，使用模拟下载进度 |

> 这两个开关仅用于本地调试和自动化测试，**生产环境请勿启用**。

### 🔐 安全说明

- **默认只监听 127.0.0.1**，局域网内的其他设备无法访问。需要局域网使用时显式设置 `HOST=0.0.0.0`。
- **可选令牌鉴权**：设置 `AUTH_TOKEN=你的令牌` 后，所有 `/api` 请求必须携带令牌（`/health` 除外）。浏览器端打开 `http://主机:4000/?token=你的令牌` 即可，前端会自动保存令牌并在后续请求（含 SSE）中携带。
- `NODE_ENV=production` 时服务器 500 错误只返回「服务器内部错误」，不透出内部异常细节。
- 本工具**没有多用户/权限体系**，请勿在不受信任的网络环境中无鉴权暴露。

### 📥 下载健壮性

- **重复下载**：同一 URL 已在队列（等待/解析/下载/暂停）中时，再次创建返回 `409 DUPLICATE_TASK`。
- **断点续传**：使用 yt-dlp `--continue`，暂停后继续从 `.part` 文件续传，服务重启后自动恢复未完成下载。
- **磁盘空间**：创建任务时记录所选画质的预估体积，下载前预检目标磁盘，不足时立即失败并提示「磁盘空间不足」；下载中途写满磁盘（yt-dlp 报 ENOSPC）同样映射为 `DISK_FULL`。
- **yt-dlp 回退**：`yt-dlp` 命令无法启动时（如仅有 .cmd shim），自动回退 `python -m yt_dlp`。
- **网络代理**：设置页「网络设置 → 网络代理」可配置 http/https/socks4/socks5 代理，保存后对视频解析与下载同时生效（透传给 yt-dlp `--proxy`）。
- **缩略图加速**：视频封面由后端代理抓取（直连优先、自动回退代理）并磁盘缓存，浏览器无需科学上网即可看到 YouTube 等平台封面；含域名白名单 + 魔数校验 + SSRF 防护。
- **引擎一键升级**：设置页「下载引擎」显示当前 yt-dlp 版本，可一键检查/升级到最新版（官方 `-U` 不支持时自动回退 `pip install -U`；有任务下载中时会拒绝升级以免文件锁损坏）。
- **系统目录选择框**：设置页「默认保存目录 → 更改...」弹出本机系统的原生文件夹选择框（Windows WinForms / macOS osascript / Linux zenity），选定路径自动回填；适用于服务运行在本机的场景，取消则保持原值。

---

## 🔌 API 文档

所有响应统一格式：

```jsonc
// 成功
{ "ok": true, "data": {...} }

// 失败
{ "ok": false, "error": { "code": "...", "message": "..." } }
```

### URL 解析

```http
POST /api/parse
Content-Type: application/json

{ "url": "https://www.youtube.com/watch?v=..." }
```

返回：

```jsonc
{
  "ok": true,
  "data": {
    "url": "...",
    "platform": "youtube",
    "id": "...",
    "title": "...",
    "uploader": "...",
    "duration": 187,
    "thumbnail": "...",
    "formats": [
      { "quality": "1080p", "format": "mp4", "container": "mp4",
        "filesize": 246960640, "hasVideo": true, "hasAudio": true }
    ]
  }
}
```

可能返回的错误码：

| code | 含义 |
| --- | --- |
| `INVALID_INPUT` | 缺少 `url` 字段 |
| `UNSUPPORTED_PLATFORM` | URL 不属于已支持的平台 |
| `NETWORK_TIMEOUT` | 无法连接视频平台服务器 |
| `YT_DLP_UNAVAILABLE` | 本机未安装 yt-dlp |
| `AGE_RESTRICTED` | 视频需要登录或年龄验证 |
| `VIDEO_UNAVAILABLE` | 视频不可访问（私有/被删/地区限制） |
| `NOT_FOUND` | 视频不存在 |
| `FORBIDDEN` | 403 权限受限 |
| `PARSE_FAILED` | 其他解析错误 |

### 平台识别

```http
POST /api/detect
{ "url": "https://www.youtube.com/watch?v=..." }
```

返回 `{ platform, id, valid, platformName }`，不实际访问网络。

### 任务

```http
GET    /api/tasks                 # 列表，支持 ?status=&platform=&search=&limit=&offset=
GET    /api/tasks/:id             # 详情
POST   /api/tasks                 # 新建（自动解析并入库）
POST   /api/tasks/:id/open-folder # 打开文件所在目录（跨平台）
GET    /api/system/yt-dlp          # yt-dlp 当前版本
GET    /api/thumb?url=...          # 缩略图代理（白名单+缓存，供前端 img 使用）
POST   /api/system/pick-directory  # 打开本机原生文件夹选择框（返回 {path}，null=取消）
POST   /api/system/yt-dlp/update   # 一键升级 yt-dlp（有活跃下载时 409）
DELETE /api/tasks/:id             # 删除（?deleteFile=true 同时删除文件）
POST   /api/tasks/:id/pause
POST   /api/tasks/:id/resume
POST   /api/tasks/:id/cancel
POST   /api/tasks/:id/retry
```

`POST /api/tasks` 请求体：

```jsonc
{ "url": "...", "quality": "1080p", "format": "mp4" }
```

下载任务错误码：

| code | HTTP | 含义 |
| --- | --- | --- |
| `DUPLICATE_TASK` | 409 | 同一 URL 已在下载队列中 |
| `DISK_FULL` | -（任务失败） | 目标磁盘空间不足（下载前预检 / 写入中 ENOSPC） |
| `YT_DLP_UNAVAILABLE` | -（任务失败） | yt-dlp 无法启动（已自动尝试 `python -m yt_dlp` 回退） |

任务对象字段：

```ts
{
  id, url, platform, title, uploader, thumbnail, duration,
  quality, format,
  status: "waiting" | "parsing" | "downloading" | "paused"
        | "completed" | "failed" | "cancelled",
  progress, speed, downloadedBytes, totalBytes, eta,
  filePath, errorMessage, errorCode,
  createdAt, updatedAt, startedAt, completedAt
}
```

### 设置

```http
GET /api/settings
PUT /api/settings       # 部分更新
```

```jsonc
{
  "defaultQuality": "1080p",
  "defaultFormat": "mp4",
  "maxConcurrent": 3,
  "defaultDownloadDir": "./downloads",
  "maxDownloadSpeed": 0,
  "requestTimeout": 30000,
  "retryAttempts": 3,
  "theme": "system"
}
```

### Dashboard

```http
GET /api/dashboard
```

返回 `todayTasks / todayCompleted / todayDownloading / todayFailed / totalDownloaded / totalTasks / successRate / platformCounts / recentTasks / dailyDownloads` 等。

### 系统

```http
GET /api/system       # 平台、CPU、内存、磁盘等
```

### 实时事件

```http
GET /api/events       # Server-Sent Events
```

事件类型：

- `task:update` — 任务状态变更
- `task:progress` — 进度更新
- `connected` / `:ping` — 心跳

---

## 🧪 自动化测试

仓库自带三套自动化测试：

### 1. 后端 API 测试（28 个用例）

```bash
cd backend
npx tsx src/index.ts &     # 启动后端
powershell -ExecutionPolicy Bypass -File test-e2e.ps1
```

覆盖：健康检查、平台识别、URL 解析、任务创建/列表/筛选、暂停/恢复/取消/重试/删除、Dashboard、设置读写、代理配置校验、缩略图代理安全校验、yt-dlp 版本接口、重复任务拒绝等。

> ⚠️ 需配合模拟模式后端运行（`SIMULATE_PARSE=1 SIMULATE_DOWNLOADS=1`），否则测试用的假 URL 会真实访问视频平台导致失败。

### 2. 压力测试（20 个并发任务）

```bash
powershell -ExecutionPolicy Bypass -File backend/test-stress.ps1
```

### 3. UI 端到端测试（16 个用例，Playwright）

```bash
npm install playwright --no-save
npx playwright install chromium
node test-ui.cjs
```

覆盖：首页、URL 解析、任务创建、下载进度、各页面、Light/Dark 切换、手机端布局。截图保存到 `screenshots/`。

---

## 🛠️ 开发约定

- TypeScript 严格模式开启（`strict: true`）
- 错误响应使用稳定的 `code` 字段，前端可基于 code 国际化
- 公共类型位于 `backend/src/types/index.ts` 和 `frontend/src/types.ts`
- 数据库写入通过 `flush()` 节流到 200ms 一次；进程退出前会同步落盘
- 进度事件通过 SSE 推送，前端 `useTasks` 自动合并

---

## 🐛 常见问题

**Q: 解析 YouTube/Bilibili 一直超时？**
A: 检查本机能否访问对应平台；或在 `.env` 中临时启用 `SIMULATE_PARSE=1` 用于调试。

**Q: yt-dlp 版本过旧怎么办？**
A: 升级 `yt-dlp` 即可：`pip install -U yt-dlp`。

**Q: 想要自定义端口？**
A: 修改 `backend/.env` 的 `PORT` 与 `frontend/vite.config.ts` 的 proxy 目标，或在 `docker-compose.yml` 中调整映射。

**Q: 能否下载需要登录的视频？**
A: 不支持。平台登录墙、付费墙、DRM 等不会被绕过。

**Q: 服务异常退出后任务会丢吗？**
A: 不会。所有任务都先入库再启动；服务重启时 `recoverOnStartup()` 会把 `downloading/parsing` 状态任务重新放回 `waiting` 队列。

**Q: 如何只清空历史而不删文件？**
A: 历史页或下载任务页 → 「删除任务」 → 「仅删除记录/任务」。

---

## 📜 版本历史

### v1.2.0（2026-12）

- 📄 下载任务 / 下载历史列表分页，每页 10 条，筛选切换自动回到第一页
- 📊 Dashboard 趋势图窗口 14 天 → **30 天**；横轴每 5 天一个日期刻度；悬停气泡显示「月日 · 任务数 · 体积」
- 🐛 修复趋势图柱子因百分比高度无法解析而不显示的既有 bug
- 📐 总体成功率卡片改为数字与进度条分行布局
- 🧭 侧边栏固定不随内容滚动；两侧标题栏高度对齐；深色主题激活项高亮增强
- 📖 新增 **[DOCKER.md](DOCKER.md)** Docker 部署完整手册

### v1.1.0（2026-11）

- 🌐 网络代理配置（设置页保存，解析与下载同时生效；容器部署见 DOCKER.md 代理章节）
- 🖼️ 缩略图后端代理 + 磁盘缓存（域名白名单 / 魔数校验 / SSRF 防护），弱网环境也能看到封面
- ⬆️ 下载引擎一键检查 / 升级 yt-dlp（`-U` 不支持时自动回退 pip；有活跃任务时拒绝）
- 🗂️ 默认保存目录支持系统原生文件夹选择框（Windows / macOS / Linux）
- 🛡️ 代码审计 22 项修复：重复任务 409、磁盘空间预检、SSE 心跳、生产错误脱敏、鉴权令牌等

### v1.0.0（2026-11）

- 初始版本：多平台解析、下载队列（并发/暂停/续传/恢复）、历史、Dashboard、设置中心、Docker 化

---

## 📜 License

MIT