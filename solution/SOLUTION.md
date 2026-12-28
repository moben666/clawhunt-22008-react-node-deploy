# 参考解说明：四个部署故障的根因与修复

初始工作区与参考解之间只有四处一行级差异，全部是部署配置类故障，
业务代码（React 组件、API 逻辑、种子数据）未作任何改动。

## 故障 1：根目录 build 脚本是空操作

- 位置：`package.json` 的 `scripts.build`
- 初始值：`"echo \"build complete\""` —— 只打印一句话，不执行任何构建，
  CI 显示绿色，但 `client/dist/` 从未生成。
- 修复：`"npm --prefix client run build"`，真正调用 Vite 构建前端。
- 为何本地没发现：开发时用 Vite dev server，不经过根目录 build 脚本。

## 故障 2：生产环境 API 地址被烘焙为 localhost

- 位置：`client/.env.production`
- 初始值：`VITE_API_BASE_URL=http://localhost:3001/api`
- 根因：Vite 的 `VITE_*` 变量在构建时被静态替换进 JS 产物。
  部署后浏览器在用户电脑上执行这段 JS，请求发往用户自己的
  `localhost:3001`，必然失败；而且端口 3001 与后端实际端口也不一致。
- 修复：`VITE_API_BASE_URL=/api`，与后端同源相对路径
  （与 `client/.env.example` 的说明一致）。
  另一种同样正确的修法：前端代码直接使用相对路径 `/api` 并删除该 env 文件。
- 为何本地没发现：开发模式下 Vite proxy 把 `/api` 转发到本地后端，
  不读 `.env.production`。

## 故障 3：服务端忽略 PORT 环境变量

- 位置：`server/server.js`
- 初始值：`const PORT = 3000;`
- 根因：多数部署平台（容器/云函数/PaaS）通过 `PORT` 环境变量分配端口，
  健康检查与流量都指向该端口；写死 3000 会导致平台连不上服务。
- 修复：`const PORT = Number(process.env.PORT) || 3000;`
  （保留本地默认 3000）。

## 故障 4：静态文件目录指向不存在的 build/

- 位置：`server/server.js`
- 初始值：`path.join(__dirname, '..', 'client', 'build')`
- 根因：`build/` 是 Create React App 的产物目录名；本项目用 Vite，
  产物在 `client/dist/`。服务端去不存在的目录找 `index.html`，
  首页与 SPA 回退全部 404，但 API 不受影响——这正是症状 4 的来源。
- 修复：`path.join(__dirname, '..', 'client', 'dist')`。

## 修复后验证

```bash
cd client && npm ci && cd ..
npm run build
PORT=4317 npm start
curl http://127.0.0.1:4317/api/health   # {"status":"ok"}
curl http://127.0.0.1:4317/             # 前端 HTML
```

完整验收见 `../verifier/verify.mjs` 及 `../VERIFICATION-LOG.md` 最新记录。初始工作区 0/14，参考解 14/14。
