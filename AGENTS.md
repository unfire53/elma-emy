# 项目接手规则

## 当前唯一开发入口

- 正式应用：`app/src`；正式网页素材：`app/public`。
- 架构为照片 Three.js 3D、阅读 DOM/CSS 2D。日常开发、构建和发布使用同一份源码。
- 先读 `README.md`、`docs/architecture.md` 和 `docs/version-unification.md`，再修改相关模块。
- `app/experiments` 保留旧 3D 整合站和历史实验，独立使用 4323 端口和实验素材。只有明确要求修改实验时才改这里。
- `archive`、`.audit`、`.integration`、`docs/history` 是历史证据；相邻 `elma-emy-release` 工作树是整理前的参考，不再承担日常开发或发布。

## 保留工作与视觉

- 开始前查看 `git status`，不要清除、回滚或顺手提交既有改动。
- 不把旧目录整文件覆盖进正式源码。按功能比较差异并验证。
- 不改变已确认的构图、纸色、木纹、字体、照片动作、阴影和缩放方式，除非本次任务要求调整它们。
- 旧实验、原始模型、研究资料、扫描、录制工具和视频保留。不要把归档副本当作当前源码。
- 正文权威输入在 `app/src/content/reading/sources`，段落身份在 `block-identities.json`；不要重新生成既有段落 ID。
- 原始研究目录保留追溯用途，正式构建不得依赖被忽略的 `content-research`、模型、Blender 或相邻工作树。
- 正式代码不导入 `app/experiments` 或归档文件。共享阅读核心放在 `app/src/lib/reading`。

## 验证与发布

- 项目根可运行 `pnpm dev`、`pnpm check`、`pnpm test`、`pnpm build`。
- 默认预览 4321；发布预览 4322；实验 4323。不要仅凭端口猜版本；发布目录包含 `build-info.json`。
- 生产构建：在 PowerShell 设置 `$env:PAGES_BASE='/elma-emy/'` 后运行 `pnpm build`，再运行 `pnpm preview:release`。
- 浏览器验收：设置 `$env:SITE_URL='http://127.0.0.1:4322/elma-emy'`，运行 `pnpm test:release`。
- 改正式素材前后检查 `pnpm --dir app check:assets`，有意更新素材后审查差异再更新清单。不能为通过检查直接重写清单。
- `.github/workflows/pages.yml` 仅从 `app` 构建，部署 `app/dist-site`。本地整理不自动意味着提交、推送或部署。
- 验收报告写明源码、分支/提交、工作区状态和测试条件，不沿用历史报告作为新版本验收。
