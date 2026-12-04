# 音辞与 Elma

唯一开发与发布源码在 **`app/`**。默认采用照片 3D、阅读 2D，沿用已确认的发布版视觉。`prototype` 已改名；相邻 `elma-emy-release` 工作树与归档只用于历史参考。

## 开始使用

首次安装，在项目根运行 `pnpm --dir app install --frozen-lockfile`。

| 操作 | 项目根命令 | 地址/产物 |
| --- | --- | --- |
| 正式站开发 | `pnpm dev`，或双击 `启动网页.bat` | http://127.0.0.1:4321/ |
| 类型检查 | `pnpm check` | 只检查正式源码 |
| 核心测试 | `pnpm test` | 正文、身份、分页、书签、动作、照片支撑 |
| 桌图浏览器验收 | `pnpm test:desk` | 先启动 4322 的 `/elma-emy/` 发布预览 |
| 正式构建 | `pnpm build` | `app/dist-site` |
| 发布预览 | `pnpm preview:release` | http://127.0.0.1:4322/ |

每个预览启动时会输出用途。正式构建的 `build-info.json` 记录来源、提交、分支和工作区状态；不要只凭端口或旧产物判断版本。

## 按 GitHub Pages 子路径验收

在项目根 PowerShell 执行：

```powershell
$env:PAGES_BASE='/elma-emy/'
pnpm build
pnpm preview:release
```

打开 http://127.0.0.1:4322/elma-emy/ 。另一个终端执行：

```powershell
$env:SITE_URL='http://127.0.0.1:4322/elma-emy'
pnpm test:release
```

生产由 `.github/workflows/pages.yml` 从 `app` 构建。以后不用在完整版和精简版之间手工同步业务代码；发布使用统一源码的 `app/dist-site`。

## 从哪里读

- [当前架构](docs/architecture.md)：模块、内容来源、实验隔离和发布流程。
- [手机冷启动测速与排查重点](docs/cold-start-profile-2026-12-04.md)：2.5 Mbps、150 ms 条件下的三轮结果和后续优化方向。
- [两版差异与整理记录](docs/version-unification.md)：比较结果、取舍、回退位置与验收。
- [接手规则](AGENTS.md)：修改与验证约定。

原始模型、材质、Blender、来源与内容研究保留原位置。截图、视频和旧交付包在 `artifacts`；回退快照和旧临时副本在 `archive`。它们不参与正式构建。

## GitHub 保存范围

仓库仅保存正式站源码、正式素材、构建配置、验收测试及必要说明。实验、研究资料、录制工具和生成的测试证据仅留在本地，不随提交上传。历史实验通过本地 `app/experiments` 保留，可运行 `pnpm --dir app exec node scripts/run-astro.mjs dev --experiments --host 127.0.0.1 --port 4323`。
