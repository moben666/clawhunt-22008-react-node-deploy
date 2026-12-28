# 来源与授权说明（Source & License）

## 来源

- 本包全部代码、文档与种子数据均为本任务原创编写，未复制任何第三方项目代码。
- 种子数据为虚构的仓库物料（SKU-1001 至 SKU-1005），不含真实业务数据、
  真实个人信息、账号、凭据或密钥。
- 应用直接依赖为公开的开源库（React、ReactDOM、Vite、@vitejs/plugin-react，
  均为 MIT 许可），通过 npm 按 `client/package.json` 中锁定的版本安装，
  本包不重新分发其代码。React 和 ReactDOM 来自 https://github.com/facebook/react ，Vite 来自 https://github.com/vitejs/vite ，React 插件来自 https://github.com/vitejs/vite-plugin-react 。
- 验证工具新增 Playwright 1.56.1（Microsoft，Apache-2.0，https://github.com/microsoft/playwright/tree/v1.56.1 ）。依赖下载地址与校验值见各 package-lock.json。浏览器由运行方安装，不随包分发。第三方许可由原权利人提供。
- 本包由 AI 辅助创作（AI-assisted authorship），含 AI 辅助编写及实测的验证器变更。自动化测试记录不代表工程师独立设计或复核证明。
  验证记录见 `VERIFICATION-LOG.md`。

## 授权

作者授予任何获得本包的人以下不可撤销的免费许可：

- 使用、复制、修改、合并、发布与再分发本包的全部或部分内容；
- 将本包用于 AI 模型的训练、微调与评测（training / evaluation），
  包括构建评测任务、参考解与验证器；
- 在上述使用中无需署名，不附带任何担保（as-is）。

唯一限制：不得将本包冒充为含有真实数据或真实凭据的样本；
其中虚构数据应保持其虚构性质被如实说明。
