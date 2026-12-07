# LCSC 硬件资产管理 — 纯静态前端（独立 Git 仓库）

基于 Vite + React + TypeScript 构建的纯静态单页应用（SPA），可部署到 **Cloudflare Workers (Static Assets)**、**Cloudflare Pages**、**EdgeOne Pages** 或 **阿里云 ESA Pages**。

## 环境变量配置

构建前复制 `.env.example` 为 `.env`（或在托管平台的构建环境变量中配置）：

```env
# 后端 Docker 服务对外访问地址（末尾不要加 /）
VITE_API_BASE_URL=https://api.your-domain.com
```

## 本地开发与构建

```bash
npm install
npm run dev     # 开发调试（默认 http://localhost:5173）
npm run build   # 构建纯静态产物到 dist/
```

## 部署指南

### 1. Cloudflare Workers (Static Assets)

仓库根目录已内置 `wrangler.jsonc`：

```bash
npm run build
npx wrangler deploy
```

或在 Cloudflare Dashboard 连接本 Git 仓库：
- **Build command**: `npm run build`
- **Deploy command**: `npx wrangler deploy`
- **Build environment variables**: `VITE_API_BASE_URL=https://你的后端域名`

### 2. EdgeOne Pages

仓库根目录已内置 `edgeone.json` 与 `public/_redirects`：
- **Framework Preset**: Vite
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**: `VITE_API_BASE_URL=https://你的后端域名`

### 3. 阿里云 ESA Pages

仓库根目录已内置 `esa.jsonc`（设置 `assets.directory: "./dist"` 与 `assets.notFoundStrategy: "singlePageApplication"`，用于接管 `BrowserRouter` 单页路由回退）：
- 在 ESA Pages 控制台的**环境变量**中添加：`VITE_API_BASE_URL=https://你的后端域名`
- 将包含 `esa.jsonc` 的代码提交并推送到 `main` 分支后触发部署即可。
