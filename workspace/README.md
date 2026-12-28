# 仓库库存看板（Inventory Dashboard）

一个小型全栈应用：React + Vite 前端，Node.js（仅内置模块，无第三方运行时依赖）后端。
后端同时提供 JSON API 并托管前端构建产物，生产环境同源部署。

## 目录

- `client/` — React 前端（Vite 构建，产物输出到 `client/dist/`）
- `server/server.js` — Node HTTP 服务：`/api/*` 接口 + 静态文件托管 + SPA 回退

## 本地开发

```bash
cd client && npm ci && cd ..
node server/server.js          # API 在 http://localhost:3000
npm --prefix client run dev    # 前端开发服务器（/api 自动代理到 3000）
```

## 生产部署（期望方式）

```bash
cd client && npm ci && cd ..
npm run build                  # 构建前端到 client/dist/
PORT=8080 npm start            # 在平台分配的 PORT 上同时提供页面与 API
```

部署平台通过环境变量 `PORT` 指定监听端口；前端在生产环境应以同源相对路径
`/api` 调用接口（构建时变量见 `client/.env.example`）。

## API 约定（请勿更改）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 返回 `{"status":"ok"}` |
| GET | `/api/items` | 返回 `{items, totalStock, totalValue}`，items 含 id/sku/name/price/stock |
| PATCH | `/api/items/:id/stock` | body `{"delta": 非零整数}`；库存不足或参数非法返回 400 与 `{error}` |
| GET | `/api/<未知路径>` | 返回 404 JSON `{error}`，不返回 HTML |

种子数据为虚构的仓库物料，共 5 条，服务重启后恢复初始值（内存存储）。
