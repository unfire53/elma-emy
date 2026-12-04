# 当前架构

更新：2026-12-03。唯一源码入口为本项目 `app/`。整理基线是发布工作树 `ae18f4b` 加整理开始时的未提交改动；完整快照在 `archive/before-source-unification-2026-12-03/`。

## 目录和职责

| 目录 | 作用 |
| --- | --- |
| `app/src/pages`、`components` | 正式网页、导航、对话框和静态阅读 API |
| `app/src/content/reading` | 可独立构建的三语正文、原件映射、永久段落身份和内容适配器 |
| `app/src/lib/reading` | 不依赖 DOM/CSS/Three 的分页、搜索、阅读状态和语义书签 |
| `app/src/scripts/site-reader.ts` | DOM 阅读适配、实际字体分页、目录、三语、搜索、进度与翻页 |
| `app/src/scripts/site.ts` | 路由、异步准备、照片与阅读切换、失败恢复 |
| `app/src/scripts/site-scene.ts` | 照片的 Three 场景、投影、阴影、动作和资源生命周期；源码保留兼容的 3D 阅读实现供研究，正式包去除纸张初始化和正文纹理上传路径 |
| `app/src/scripts/photo-*` | 照片动作、支撑/碰撞和阴影计算 |
| `app/public`、`asset-manifest.json` | 经发布版确认的网页素材及 SHA-256 清单 |
| `app/scripts`、`tests` | 正式构建、资产检查和正式验收 |
| `app/experiments` | 独立的旧页面、旧 3D 整合站、原始高清网页素材、研究工具和历史检查 |
| `docs/history`、`archive` | 历史交接和冻结副本；不参与正常搜索、类型检查与构建 |
| `artifacts`、`tools/video` | 已有视频/截图/交付包，以及录制辅助工具 |
| `models`、`materials`、`scenes`、`sources`、`content-research` | 原始资产、Blender 与内容研究，原位置保留 |

## 正式站

Astro 生成 5 个网页入口：`/`、`/site/`、`/site/letters/`、`/site/elma/`、`/site/about/`（首页有两个兼容地址）。桌面与手机默认均为照片 3D、阅读 2D。阅读路径不要求可用的 WebGL；正文按当前语言加载，三语 API、全文搜索与语义续读沿用发布版。

普通开发也使用公开站模式，确保阅读与正式包一致。原件扫描与旧 3D 阅读研究继续在实验入口提供。站点显示、CSS、客户端脚本和素材以发布基线为准，本次整理不修改视觉方案。

正式桌图比较单张裁图与当前取景所需的 512 像素 AVIF 瓦片字节数，CSS 与 Three.js 共用解码结果。手机竖屏通常选择六片，常见横屏电脑选择单图。首页立即请求高清桌图，首张照片等待其解码完成；不显示首屏低清预览，也不额外预加载场景脚本、光照或显示 LUT。见[木桌加载规则](desk-crop.md)及[弱网优化验收](weak-startup-2026-12-04.md)。

## 实验

`pnpm dev:experiments` 单独启动 4323。原 31 个实验网页保留旧路径；该端口 `/site/` 是整理前的完整 3D 整合站。根页面是实验导航。实验素材在 `app/experiments/public`，与正式 74 项素材隔离，避免压缩清单/动作元数据互相覆盖。

两种构建共用应用依赖、正文适配器与纯阅读核心；实验不能被正式模块导入。实验独立输出 `dist-experiments`，正式发布输出 `dist-site`。实验开发服务使用独立缓存并绕开正式服务的单实例锁，因此 4321 与 4323 可以同时运行。

## 构建和版本

`pnpm build` 和 `pnpm build:site` 都调用同一正式构建。先检查素材清单，再 Astro 构建，生成按动作分片的动画，最后打包 `app/dist-site`。生产只包含正式入口、API、被依赖的客户端包、正式素材和 `build-info.json`。

`build-info.json` 记录源码目录、渲染模式、分支、提交、工作区是否有改动和生成时间。GitHub Actions 工作目录为 `app`，由 `main` 推送触发；本次仅本地整理，未发布。

另合入完整版的桌面图请求复用：CSS、预加载和 Three.js 使用相同请求模式，减少重复下载，不修改图像数据或材质。

详细差异、保留决定和验收记录见 [源码统一记录](version-unification.md)。历史设计不代表当前实施状态。


## GitHub 边界

GitHub 仅跟踪正式应用、素材、正式构建与验收所需文件。上文实验、视频工具及研究目录说明本机保留布局，不表示这些目录随仓库分发。实验、研究和历史证据均已列入忽略规则。正式构建已通过仅导出暂存源码的独立验证，不依赖这些本机目录。
