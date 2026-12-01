# 电脑版光影迁移小样

2026-11-29：新信纸增加独立的 PBR Neutral 显示压缩，纸墨共享受光；桌面及电脑日记保留本文件的 AgX 管线。详见 [信纸材质校准](PAPER-MATERIAL.md)。下方纸材 AgX 后提亮 1.45 倍的说明不再适用于当前音辞信纸。

2026年11月28日。从 `D:\CODEX_file\yorushika_3d_web` 迁移网页光照，接入 `/paper-study/` 和 `/elma-study/`。用本机 Edge 打开：

- [音辞信纸](http://127.0.0.1:4321/paper-study/)
- [Elma 日记](http://127.0.0.1:4321/elma-study/)

保留原固定纸张规格、83% 近看比例、滚轮阅读与原生拖选/复制。右上角仍可切换日光与柔光。手机页面和旧 DOM 阅读原型不使用此模块。

## 迁移内容

`src/scripts/reading-light.ts` 适配旧项目的 `src/desk-light.ts`、`src/v17/scene.ts`：

- 窗洞与窗台的解析可见性、太阳圆盘柔边；纸边与书脊由 4096px 实时阴影图表现。
- 旧 archive 版去除照片后的空桌 RGBM 间接光，按线性 `rgb × alpha × π` 解码。
- 含天空反射代理的房间 EXR 探针、PMREM 与房间盒投影反射；关闭重复的探针漫反射。
- Blender 导出的 64³ AgX / Medium High Contrast 显示 LUT，已含 -0.65 EV。材质局部应用后输出 sRGB，不再叠加 ACES 或修改全局 ShaderChunk。
- 原 4K 木色与 2K 法线/粗糙度，按旧场景每块纹理对应 1.2m 的 UV 比例适配。

只在光照空间把当前 Z-up 场景映射至旧 Y-up 房间，按 2 倍构图尺度调整，并将大面积窗影移出主要正文区。纸张几何、相机投影、HTML-in-Canvas 的 sRGB 解码和交互矩阵维持原实现。光照钩子组合已有文字着色钩子，避免覆盖文字上传适配。

## 素材与复现

`public/assets/reading-light/` 包含六份本地资源，共 7,020,864 字节（约 6.70 MiB）。运行不依赖旧项目目录。`provenance.json` 记录每个文件的源路径、字节数和 SHA-256。

旧工程仍在原位置时，可执行 `pnpm assets:reading-light` 重建本地拷贝，或 `node scripts/prepare-reading-light.mjs <旧项目目录>` 指定来源。该命令只向当前项目写入，不修改旧项目。

空桌光图来自旧 `blender/bake_archive_desk.py` 的历史烘焙，并非本次新烘焙，也不是 V17 精修版带照片的光图。书本/信纸的环境漫反射使用空桌光场与按法向调整的反弹光近似；没有声称重新烘焙当前书本的间接光或完整还原 Cycles。柔光对照关闭直射并将已有间接光增至两倍，不是另一套物理天空烘焙。

## 验证

本地 Astro 服务运行时执行：

```powershell
pnpm check
pnpm build
pnpm test:reading-light
pnpm test:paper-study
pnpm test:elma-study
pnpm test:study-clarity
```

继续使用项目已有 JavaScript Playwright 与本机 Edge。`test:reading-light` 检查资源加载、实际着色管线、浏览器/着色器错误、WebGL 状态、日光/柔光的纸面像素差、近看和静止停绘，并输出全貌、近看与柔光截图。原信纸和日记测试另外验证真实鼠标选字、复制、固定排版、DPR1/2、返回和滚动。报告位于被 Git 忽略的 `test-results/reading-light/`、`paper-study/`、`elma-study/` 与 `clarity/`。

本轮结果：类型检查 0 错误/警告；静态构建成功（保留 Three.js 包大于 500kB 的分包提示）；光照 13 项、信纸 42 项、日记 69 项、文字精度 20 项检查全部通过，合计 144 项，浏览器错误为空。前后对比图为 `test-results/reading-light/comparison.png`，迁移前使用此前同规格的日光验收截图。

## 阅读对比度调整

用户反馈首轮迁移后纸面发灰、文字偏淡。黑白样块诊断中，白色约显示为 RGB 206，纯黑仍约为 RGB 38：旧摄影场景的 AgX 显示白点压暗了白纸，默认纸张镜面反射抬亮了深墨色。

正文纸面现改为 `MeshPhysicalMaterial`，`specularIntensity=.06`，并在 AgX 输出的线性空间对阅读纸材单独校准显示白点（乘以 1.45，不增加黑位偏移）。正文墨色改为音辞深蓝 `#203247`、日记炭黑 `#252a30`，纸底改为 `#faf8f1`。桌面继续沿用原迁移的显示转换；纸面保留真实受光、纸纹、阴影与原生文字交互。

光照测试增加实际正文行的渲染像素检查。对近看第一行的像素，取亮度第 95 百分位代表纸面、第 5 百分位代表笔画内侧，按相对亮度计算对比度；这不是整站 WCAG 验收。音辞日光/柔光分别约 9.09:1/9.44:1，日记约 9.37:1/9.74:1。当前光照 19 项检查通过，类型检查与构建通过。调整前截图及对比图位于 `test-results/ink-contrast/`。

仅完成本机桌面 Edge 验证；其他浏览器、手机实机、整日光照与翻书动作不属于本轮。
