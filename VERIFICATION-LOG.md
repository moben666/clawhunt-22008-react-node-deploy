# Windows 验证记录 · 2026-12-28

Windows 11 10.0.22631，Node v24.22.3，npm 10.9.4，Playwright 1.56.1，Edge 159.0.4402.78。使用已缓存依赖及全新应用目录。以下记录对应本版验证器，旧版 Linux 数据仅适用于旧脚本。本次未在 Linux 或云平台测试。

在标准 npm.cmd 可用的 PowerShell 中执行以下准备命令。使用新环境时应先联网填充缓存，或不设置离线变量。

```powershell
$env:VERIFIER_CHANNEL='msedge'
$env:npm_config_offline='true'
cd verifier
npm.cmd ci --no-audit --no-fund
cd ..
```

## 基线命令与输出

目标绝对路径前缀以 <ROOT> 替换。exit 为 PowerShell 读取的进程退出码。两次运行结束后，指定端口和 3000 均无监听。两份 client/package.json 的 SHA-256 与安装前一致。

```text
node verifier/verify.mjs workspace
target: <ROOT>/workspace
port:   60853
FAIL  npm run build produces client/dist/index.html -- dist/index.html missing after build
FAIL  no local API URL in production
FAIL  npm start serves on the PORT environment variable (GET /api/health) -- no response on port 60853 within 15s; server log:  | inventory dashboard listening on port 3000
FAIL  browser loads /api/items on this origin -- server unreachable
FAIL  inventory visible and +/- buttons persist changes -- server unreachable
FAIL  all five seeds and totals -- server unreachable
FAIL  stock-in and totals -- server unreachable
FAIL  stock-out and totals -- server unreachable
FAIL  oversell leaves inventory intact -- server unreachable
FAIL  illegal deltas never change inventory -- server unreachable
FAIL  built HTML at / -- server unreachable
FAIL  browser loads JS with valid MIME -- server unreachable
FAIL  SPA route renders dashboard -- server unreachable
FAIL  unknown API returns JSON 404 -- server unreachable

result: 0 passed, 14 failed
exit=1
```

```text
node verifier/verify.mjs solution
target: <ROOT>/solution
port:   58968
PASS  npm run build produces client/dist/index.html
PASS  no local API URL in production
PASS  npm start serves on the PORT environment variable (GET /api/health)
PASS  built HTML at /
PASS  all five seeds and totals
PASS  browser loads /api/items on this origin
PASS  inventory visible and +/- buttons persist changes
PASS  browser loads JS with valid MIME
PASS  SPA route renders dashboard
PASS  stock-in and totals
PASS  stock-out and totals
PASS  oversell leaves inventory intact
PASS  illegal deltas never change inventory
PASS  unknown API returns JSON 404

result: 14 passed, 0 failed
exit=0
```

## 回归结果

在独立副本上逐个运行验证器，括号为退出码。基线之外的变体均由参考解构造。v2 是原始二审附件，patched 为当前版本。回归脚本使用以下命令，第三个参数是尚不存在的临时输出目录。每个副本会单独安装依赖并写日志。

```sh
node verifier/regress.cjs . verifier/verify.mjs ../run-matrix
```

| case | v2 (exit) | patched (exit) |
|---|---:|---:|
| altapi | 14/14 (0) | 14/14 (0) |
| ascii | 13/14 (1) | 14/14 (0) |
| corrupt | 14/14 (0) | 13/14 (1) |
| detached | 14/14 (0) | 12/14 (1) |
| disabled | 14/14 (0) | 12/14 (1) |
| htmlbase | 13/14 (1) | 14/14 (0) |
| norender | 11/14 (1) | 11/14 (1) |
| only3 | 14/14 (0) | 12/14 (1) |
| padded | 12/14 (1) | 11/14 (1) |
| partial | 12/14 (1) | 9/14 (1) |
| queryv | 14/14 (0) | 14/14 (0) |
| seedname | 13/14 (1) | 7/14 (1) |
| solution | 14/14 (0) | 14/14 (0) |
| spafake | 14/14 (0) | 8/14 (1) |
| split | 14/14 (0) | 14/14 (0) |
| staticdir | 14/14 (0) | 14/14 (0) |
| stringprice | 14/14 (0) | 6/14 (1) |
| subpath | 14/14 (0) | 11/14 (1) |
| workspace | 0/14 (1) | 0/14 (1) |
| wrongapi | 13/14 (1) | 11/14 (1) |
| wrongmime | 13/14 (1) | 10/14 (1) |

另在 44362 上预先启动参考服务，将候选的 start 改为立即失败。v2 误通过 14/14，当前版本在发出业务请求前报告 EADDRINUSE 并以 1 退出。端口占用属于环境错误，应改用空闲端口重新验收。

## Linux 独立复跑（2026-12-28）
环境：Linux x86_64, Node v24.22.1, npm 10.9.4, Playwright Chromium Headless Shell 141.0.7390.37
命令：cd verifier && npm ci && npx playwright install chromium；node verifier/verify.mjs workspace → 0 passed, 14 failed, 退出码1；node verifier/verify.mjs solution → 14 passed, 0 failed, 退出码0；node verifier/regress.cjs . verifier/verify.mjs ../run-matrix → 21组全部符合预期，退出码0。无残留服务进程。注：--with-deps 系统依赖安装在本环境 apt 卡住，改用无系统依赖安装，浏览器正常运行。
