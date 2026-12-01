# 电脑三维文字清晰度优化

2026年11月28日。仅修改 `/paper-study/` 与 `/elma-study/` 的采样精度，不改变正文排版、镜头放大比例、光照材质或交互方式；手机文件未修改。

## 修改原因与方法

原实现按HTML默认布局尺寸上传正文快照。例如1440×1000、DPR=1时，近读纸面宽1195.2 CSS px，但纹理仅800px宽；DPR=2时原画布被限制在1.75倍，正文源宽1400px。放大纹理及画布二次缩放使细笔画变软。

新增 `src/scripts/study-resolution.ts`，从纸面投影大小和实际画布密度计算纹理尺寸，通过 `texElementSubImage2D(..., element, { width, height })` 请求更高精度的HTML栅格化。布局仍是信纸800×1120、日记800×1000，正文24px，所有换行与行距保持不动。没有放大DOM、添加隐藏正文或锐化滤镜。

画布匹配屏幕设备像素，设约8M像素上限；正文纹理采用1.25倍适度超采样，长边最多4096px或设备纹理上限。Elma近读时降低非当前页的纹理精度，切换到该页时恢复，不累积高精度纹理。超大屏幕达到预算上限后仍可能存在一定采样损失，不承诺任意分辨率无损。

依据：[Chrome尺寸与单位](https://developer.chrome.com/docs/web-platform/html-in-canvas/concepts#sizing-and-units)、[纹理尺寸参数示例](https://developer.chrome.com/docs/modern-web-guidance/guides/visual-design/expose-canvas-content-to-browser-features?hl=en)。本机Edge已实测新参数上传且WebGL错误码为0。

## 实测与验证

1440×1000视口近读：

| 场景 | 原文字纹理 | 新文字纹理 | 新画布 |
| --- | --- | --- | --- |
| 音辞 DPR1 | 800×1120 | 1494×2092 | 1440×1000 |
| 音辞 DPR2 | 1400×1960 | 2926×4096 | 2880×2000 |
| Elma 当前页 DPR1 | 800×1000 | 1495×1868 | 1440×1000 |
| Elma 当前页 DPR2 | 1400×1750 | 2989×3736 | 2880×2000 |

`pnpm test:study-clarity` 20项通过，覆盖文字纹理满足显示精度、画布物理像素、纹理尺寸上限、Elma非当前页分配、WebGL错误和大视口8M预算。`pnpm test:paper-study` 42项、`pnpm test:elma-study` 69项回归通过，包含镜头前后逐行版式一致、真实鼠标拖选、复制、滚动与DPR2坐标对齐。类型检查及静态构建通过。

同布局同视角的前后截图在 `test-results/clarity/`，`*-before-1/2.png` 为修改前，`*-after-1/2.png` 为修改后。已人工查看对照；清晰度主观改善不等于已证明与原生DOM完全相同。此记录替代旧小样说明中DPR上限1.75及默认纹理尺寸的历史数值。
