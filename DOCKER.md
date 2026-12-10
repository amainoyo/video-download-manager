# 🐳 Docker 部署指南

> 在线视频下载管理器 —— Docker / Docker Compose 部署手册
> 适用版本：v1.3.1+ ｜ 镜像基座：`node:20-alpine`（内置 yt-dlp + ffmpeg）

---

## 目录

1. [前置要求](#1-前置要求)
2. [快速开始](#2-快速开始)
3. [配置项全解](#3-配置项全解)
4. [数据持久化](#4-数据持久化)
5. [代理配置（重要）](#5-代理配置重要)
6. [安全加固](#6-安全加固)
7. [反向代理与 HTTPS](#7-反向代理与-https)
8. [yt-dlp 保持最新](#8-yt-dlp-保持最新)
9. [备份与恢复](#9-备份与恢复)
10. [升级与回滚](#10-升级与回滚)
11. [常见问题 FAQ](#11-常见问题-faq)
12. [运维命令速查](#12-运维命令速查)

---

## 1. 前置要求

| 软件 | 最低版本 | 说明 |
|---|---|---|
| Docker Engine | 20.10+（建议 24+） | 含 Compose v2（`docker compose` 子命令） |
| 磁盘空间 | ≥ 2 GB 起步 | 镜像约 500 MB + 你的下载视频占用 |
| 网络出站 | 视平台而定 | 下载 YouTube 等需要容器能访问对应平台（见[第 5 节](#5-代理配置重要)） |

验证安装：

```bash
docker --version
docker compose version
```

> 💡 本文所有命令默认在项目根目录（含 `Dockerfile` 的目录）执行。Windows 用户可在 PowerShell 中执行，命令相同。

---

## 2. 快速开始

### 方式 A：Docker Compose（推荐）

```bash
# 1. 拉取/进入项目
cd video-download-manager

# 2. 构建并后台启动
docker compose up -d --build

# 3. 查看状态（health 应为 healthy）
docker compose ps

# 4. 浏览器打开
#    http://localhost:4000
```

### 方式 B：纯 docker 命令

```bash
# 构建镜像
docker build -t video-download-manager:v1.3.1 .

# 运行（数据落到当前目录的 ./vdm-data 与 ./vdm-downloads，方便备份）
docker run -d \
  --name video-download-manager \
  -p 4000:4000 \
  -v "$PWD/vdm-data:/app/backend/data" \
  -v "$PWD/vdm-downloads:/app/backend/downloads" \
  -e TZ=Asia/Shanghai \
  --restart unless-stopped \
  video-download-manager:v1.3.1

# 查看日志
docker logs -f video-download-manager
```

### 验证部署

```bash
curl http://localhost:4000/health
# 期望输出: {"ok":true,"ts":...}
```

启动日志中确认引擎就绪：

```
[entrypoint] yt-dlp version: 2026.xx.xx
[entrypoint] ffmpeg: ffmpeg version ...
[server] listening on http://0.0.0.0:4000
```

---

## 3. 配置项全解

所有配置通过**环境变量**注入（`docker-compose.yml` 的 `environment` 或 `docker run -e`）。

### 3.1 核心配置

| 变量 | 默认值（容器内） | 说明 |
|---|---|---|
| `PORT` | `4000` | 服务监听端口（容器内） |
| `HOST` | `0.0.0.0` | **容器内保持 0.0.0.0**，对外暴露范围由 `-p` 绑定决定（见下） |
| `NODE_ENV` | `production` | 生产模式，错误信息不泄漏堆栈 |
| `DATABASE_PATH` | `/app/backend/data/app.db` | SQLite 数据库（sql.js），务必挂 volume |
| `DOWNLOAD_DIR` | `/app/backend/downloads` | 视频保存目录，务必挂 volume |
| `YTDLP_PATH` | `/usr/local/bin/yt-dlp` | yt-dlp 可执行文件路径 |

### 3.2 下载行为

| 变量 | 默认 | 说明 |
|---|---|---|
| `MAX_CONCURRENT` | `3` | 最大并发下载任务数（设置页可改，改后持久化进数据库） |
| `MAX_DOWNLOAD_SPEED` | `0` | 全局限速，字节/秒；`0`=不限速。如限 2MB/s 填 `2097152` |
| `DOWNLOAD_TIMEOUT` | `600000` | 单任务超时（毫秒） |
| `REQUEST_TIMEOUT` | `30000` | 解析请求超时（毫秒） |
| `RETRY_ATTEMPTS` | `3` | yt-dlp 自动重试次数 |

### 3.3 网络与代理

| 变量 | 默认 | 说明 |
|---|---|---|
| `PROXY_URL` | 空 | yt-dlp 代理**初始值**（http/https/socks4/socks5）；启动后可在设置页修改并持久化 |
| `CORS_ORIGIN` | `*` | 同源部署无需改动 |

### 3.4 安全

| 变量 | 默认 | 说明 |
|---|---|---|
| `AUTH_TOKEN` | 空（关闭） | 设置后所有 `/api` 请求需带 `Authorization: Bearer <token>` |
| `LOG_LEVEL` | `info` | 日志级别 |

> 说明：`MAX_CONCURRENT`、`PROXY_URL`、默认质量/格式等在**设置页修改后写入数据库**，优先级高于环境变量（环境变量只是首次启动的种子值）。

### 3.5 端口暴露范围（`-p` 的写法很关键）

```yaml
ports:
  - "4000:4000"           # 绑定 0.0.0.0：局域网/公网可访问（配好 AUTH_TOKEN！）
  - "127.0.0.1:4000:4000" # 仅本机可访问：最安全 ✅
```

---

## 4. 数据持久化

容器可随意删除重建，只要两个 volume 还在，历史/任务/视频都在。

| 容器内路径 | 内容 | 丢失后果 |
|---|---|---|
| `/app/backend/data` | SQLite 数据库（任务、历史、设置） | 历史记录和设置全丢 |
| `/app/backend/downloads` | 下载的视频文件 | 已下载文件丢失 |

### 命名卷（compose 默认方案）

```bash
docker volume ls | grep vdm   # 卷名如 <项目名>_data / <项目名>_downloads
```

数据在 Docker 管理目录下（Linux: `/var/lib/docker/volumes/.../_data`）。

### 宿主机绑定（更易备份，推荐手动指定）

把 `docker-compose.yml` 的 volumes 改成：

```yaml
    volumes:
      - ./volumes/data:/app/backend/data
      - ./volumes/downloads:/app/backend/downloads
```

> ⚠️ Linux 宿主机绑定目录时，若容器报权限错误，给目录放行容器内 node 用户（uid 1000）：
> `sudo chown -R 1000:1000 ./volumes`

---

## 5. 代理配置（重要）

**这是 Docker 部署最容易踩的坑**：容器里的 `127.0.0.1` 是容器自己，不是你宿主机上的 v2rayN/Clash！

宿主机跑着 `127.0.0.1:10808` 的代理，容器要连它必须写成：

| 宿主机 OS | 容器内应填的代理地址 |
|---|---|
| Linux | `http://172.17.0.1:10808`（docker0 网桥）或 `http://host.docker.internal:10808` 需加 `extra_hosts: ["host.docker.internal:host-gateway"]` |
| Windows / macOS (Docker Desktop) | `http://host.docker.internal:10808` |
| 任意（局域网通用） | `http://<宿主机局域网IP>:10808` |

同时**宿主机代理软件要开启"允许局域网连接"（Allow LAN）**，否则拒绝来自容器的连接。

compose 写法：

```yaml
services:
  app:
    environment:
      - PROXY_URL=http://host.docker.internal:10808
    extra_hosts:
      - "host.docker.internal:host-gateway"
```

设置页「网络设置 → 网络代理」同样支持运行时修改（保存即对解析和下载生效）。

> B 站等国内平台不需要代理；代理仅对无法直连的平台生效。设置页里留空 = 不走代理。

---

## 6. 安全加固

- **公网/局域网暴露时务必设置令牌**：

  ```yaml
  environment:
    - AUTH_TOKEN=一串随机长字符串
  ```

  首次访问用 `http://服务器IP:4000/?token=你的令牌`，前端会自动保存令牌，之后正常访问即可。

- 仅本机使用 → 端口绑定 `127.0.0.1:4000:4000`，无需令牌
- 不要以 root 之外的方式修改容器内文件属主（镜像默认 node 用户即可运行）
- 应用只处理公开/已授权资源，请勿用于绕过 DRM/付费墙

---

## 7. 反向代理与 HTTPS

SSE 实时进度推送需要**关闭代理缓冲**，否则进度条不动：

### Nginx

```nginx
server {
    listen 443 ssl;
    server_name vdm.example.com;
    # ssl_certificate ...; ssl_certificate_key ...;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";

        # SSE 关键两行：
        proxy_buffering off;
        proxy_read_timeout 3600s;
    }
}
```

### Caddy（自动 HTTPS）

```caddy
vdm.example.com {
    reverse_proxy 127.0.0.1:4000
}
```

> Caddy 对 SSE 默认不缓冲，可直接用。

---

## 8. yt-dlp 保持最新

YouTube 反爬策略变化频繁，yt-dlp 需常更新。两种方式：

| 方式 | 操作 | 持久性 |
|---|---|---|
| **设置页一键升级**（推荐，快） | 打开 设置 → 下载引擎 → ⬆ 升级到最新版 | 存活到**下次重建容器**为止 |
| 重建镜像（彻底） | `docker compose build --no-cache --pull && docker compose up -d` | 永久 |

> 设置页升级是往容器内的系统 Python 里 `pip install -U yt-dlp`，容器删除/重建后回到镜像里的版本。生产建议：升级成功用一段时间后，择机重建镜像固化版本。
>
> 进阶（重建镜像时自动拉最新 yt-dlp）：把 Dockerfile 中 `pip3 install ... yt-dlp` 保持不变即可——只要不带 `--no-cache` 层缓存可能复用旧版本，重要升级用 `docker compose build --no-cache` 强制重装。

---

## 9. 备份与恢复

### 备份

```bash
# 方式1：命名卷 → tar
docker run --rm -v vdm_data:/from -v "$PWD:/to" alpine \
  tar czf /to/vdm-data-backup.tar.gz -C /from .

# 方式2：绑定挂载就是普通目录，直接复制
#   （建议先停应用，保证 SQLite 文件一致性）
docker compose stop app
cp -r ./volumes ./backup-$(date +%F)
docker compose start app
```

### 恢复

```bash
docker compose down
docker run --rm -v vdm_data:/to -v "$PWD:/from" alpine \
  tar xzf /from/vdm-data-backup.tar.gz -C /to
docker compose up -d
```

> 数据库很小（几 MB），可加入 cron 定时备份；`downloads` 卷按视频价值自行取舍。

---

## 10. 升级与回滚

```bash
git pull                                  # 更新源码
docker compose build --pull && docker compose up -d   # 重建并滚动启动
docker compose ps                         # 确认 healthy
```

回滚（compose 会保留上一镜像）：

```bash
docker compose down
git checkout <上个版本 tag>
docker compose build && docker compose up -d
```

数据不会因升级丢失（都在 volume 里）。

---

## 11. 常见问题 FAQ

**Q1：解析成功但下载失败，日志有 `HTTP Error 403: Forbidden`？**
yt-dlp 版本过旧（YouTube SABR/PO Token 变更）。→ 见[第 8 节](#8-yt-dlp-保持最新)升级 yt-dlp。

**Q2：解析一直超时/连不上 YouTube？**
容器没走代理。→ 见[第 5 节](#5-代理配置重要)；容器内测试：
`docker exec -it video-download-manager curl -x http://host.docker.internal:10808 -sI https://www.youtube.com`

**Q3：进度条不动 / 页面无实时刷新？**
反代缓冲了 SSE，加 `proxy_buffering off;`（见第 7 节）。

**Q4：日志里 `[server] listening on 127.0.0.1`，容器外打不开？**
`HOST` 被覆盖成了 127.0.0.1，容器内必须是 `0.0.0.0`（默认就是，检查你有没有手动设过）。

**Q5：Permission denied 写数据库/下载目录？**
Linux 绑定挂载权限：`sudo chown -R 1000:1000 ./volumes`。

**Q6：Dashboard 日期统计差一天？**
容器默认 UTC，加 `TZ=Asia/Shanghai` 环境变量（应用层已用 UTC 归一，此变量主要影响日志可读性）。

**Q7：群晖/Unraid 怎么用？**
用 compose 文件部署（Container Manager / Compose 功能粘贴 `docker-compose.yml` 修改 volumes 即可）。

**Q8：ARM 设备（树莓派/Apple Silicon）兼容吗？**
node:20-alpine、ffmpeg、yt-dlp 均有 arm64 版本，直接本地 `docker build` 即可。

**Q9：如何迁到另一台机器？**
打包两个 volume（第 9 节）+ 部署同版本镜像 + 恢复卷 → 历史/设置/视频原样还原。

**Q10：容器内"更改..."目录选择按钮点了没反应？**
预期行为：原生目录框需要桌面环境，Docker 里不可用，请手动输入**容器内路径**（如 `/app/backend/downloads/xxx`）。

---

## 12. 运维命令速查

```bash
docker compose up -d --build    # 构建+启动
docker compose ps               # 状态（health）
docker compose logs -f app      # 跟踪日志
docker compose restart app      # 重启
docker compose down             # 停止并移除容器（数据卷保留）
docker compose down -v          # ⚠️ 连数据卷一起删除（慎用！）

docker exec -it video-download-manager sh            # 进容器
docker exec video-download-manager yt-dlp --version  # 查 yt-dlp 版本
docker stats video-download-manager --no-stream      # 资源占用
docker volume ls                                     # 数据卷列表
```

---

*文档版本：2026-12 ｜ 对应应用 v1.3.1 ｜ 有问题欢迎提 issue*
