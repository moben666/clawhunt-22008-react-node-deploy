# React + Node · 部署排障 — 完整任务包

一个中等难度的部署排障任务项：小型仓库库存看板（React + Vite 前端、
Node 内置模块后端、同源部署），初始工作区中埋有四个部署故障（根因相互独立，运行表现存在遮蔽关系），
考生需定位并修复，使应用可按标准方式构建与启动。

## 包内容

| 路径 | 内容 |
| --- | --- |
| `TASK.md` | 任务说明（给考生）：场景、症状、约束、验收标准，不泄露故障位置 |
| `workspace/` | 初始工作区：可独立安装/启动，稳定复现全部部署故障 |
| `solution/` | 参考解：修复后的完整工作区 + `SOLUTION.md` 逐故障根因与修复说明 |
| `verifier/` | 黑盒验证器 `verify.mjs` + `VERIFIER.md` 检查项与公平性说明 |
| `VERIFICATION-LOG.md` | 实测记录：真实命令、环境版本与原始输出 |
| `LICENSE.md` | 来源与授权说明（含 AI 辅助创作声明） |

## 快速验证

将任务说明和 workspace 单独提供给答题者。保留参考解、评测脚本及实测日志用于验收。
请在独立的临时环境中运行可信副本，确保 3000 端口空闲。正式批量评测应隔离各候选项目，禁止读取答案、修改验证器或访问宿主凭据。

使用 Node.js 18 以上和 npm，建议用复测环境 Node 24、npm 10。应用及评测依赖均附锁文件。首次安装需要 npm 和 Playwright 下载源，或已预置缓存。

```sh
cd verifier
npm ci
npx playwright install chromium
cd ..
node verifier/verify.mjs workspace
node verifier/verify.mjs solution
```

已有 Edge 的 Windows 可在 PowerShell 中设置 `$env:VERIFIER_CHANNEL='msedge'`，省略浏览器下载。最小 Linux 镜像需预装 Chromium 系统依赖。工作区与参考解各自首次执行时会在 client 内自动运行 npm ci。更换依赖后须在对应 client 目录重新运行 npm ci。

初始工作区应为 0/14、退出码 1。参考解应为 14/14、退出码 0。验证器依赖仅用于验收，不进入应用运行时。旧版本测试结果与本版结果分列于 VERIFICATION-LOG.md。

## 设计要点

- 四个故障分属不同层面：构建脚本空操作、构建时 env 烘焙 localhost、
  服务端忽略 `PORT`、静态目录名与构建工具不符（build/ vs dist/）；
  本地开发均被 dev server / proxy 掩盖，部署后才暴露，符合真实排障场景。
- 检查构建、HTTP、浏览器显示与入出库交互。范围见 verifier/VERIFIER.md。
- 初始工作区与参考解仅四处一行级差异，业务代码完全一致，
  便于评测时对照与判分。

## 来源与授权

全部代码与虚构种子数据为本任务原创，无真实数据/凭据/隐私；
AI 辅助创作。许可涵盖使用、修改、再分发及 AI 训练/评测用途，
详见 `LICENSE.md`。
