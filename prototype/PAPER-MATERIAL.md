# 信纸材质校准

**2026-11-29 中文译图参照版更新：** 当前以 Odeinjul `04-02.png` 的明显粗纹纸面为目标，替代下文首轮“平滑书写纸”方向。使用内置 imagegen、以该译图为参照生成无字纸面，母版与完整提示词保存在 `materials/writing-paper-reference-v2/`，网页素材为 `public/assets/study/reference-paper-v2.webp`。它是一张带细微定向明暗的生成外观纹理，不是实物扫描，也不是无光照的物理反照率。材质在场景受光后保留其细节明暗，避免日光显示压缩冲掉纸纹；纸张、文字和几何投影仍参与场景光照。这是混合渲染方案，不能宣称微观纹理可完整重新打光。纹理以整张纸覆盖，无重复拼缝。纸厚调整为制作设定的0.28mm，仍保持贴桌间隙及固定排版。手机重新烘焙后两图合计约92KiB。

本次参照版验证：类型检查45个文件0错误/警告；静态构建成功（既有Three分包体积提示保留）；信纸42项、手机178项、光照19项，共239项通过，最终截图浏览器错误为空。日光/柔光样本文字行对比度约3.67:1/5.28:1。前后对照为 `test-results/paper-stock/comparison-v2.png`，左右使用相同视口的真实页面截图。下方328项记录属于前一轮平滑纸材，未在本轮冒称全部重跑。

2026-11-29。入口：[电脑信纸](http://127.0.0.1:4321/paper-study/) 与 [手机书信](http://127.0.0.1:4321/mobile-study/?section=letters)。以已有 `letters-reference.webp` 中较平滑的书写纸为视觉参照，减轻此前均匀的浮雕颗粒，改善薄纸的接触、起伏与墨迹受光。

## 纸材与形状

- `scripts/prepare-paper-stock.mjs` 从已有 ambientCG Paper001 生成独立的 `stock-color/normal/roughness.webp`，不覆盖日记使用的原材质。Paper001 官方制作方式为 **Approximation**，本次也没有新增实物扫描。
- 三个通道为 1024×600，约 1.23 MiB。约定覆盖 84×49.2598 mm，保留原图长宽比；这是制作尺度，不能当作来源实测尺寸。颜色围绕 `#faf8f1` 保留很弱的浆料分布；法线强度 `.055`，粗糙度图均值约 `.74`，反射强度 `.32`。
- `src/scripts/writing-paper.ts` 统一电脑材质与手机烘焙。重复纤维和整张纸的轻微色泽变化分开，后者不随纤维平铺重复。
- 纸厚 0.11 mm，贴桌区域保留约 0.015 mm 数值间隙，替代此前约 0.61 mm 整体悬空。薄背面与封闭侧壁形成实际厚度；不对称边角与亚毫米起伏共同产生真实法向和投影。信纸阴影图仍为 4096px，但取景收紧到纸张附近。

## 受光、排版与选字

- 新信纸使用独立的 PBR Neutral 显示压缩与视觉白平衡，替代纸面在 AgX 后乘 1.45 的处理；桌面和电脑日记继续使用原房间 AgX 管线。平滑纸材采样的间接光在 RGBM 解码后进行九点去噪，柔光也按其偏冷光谱校准，避免将旧光图噪点当作纸纹。`lighting.inspect()` 分别报告 `display` 与 `writingStockDisplay`。
- 墨迹在物理着色之前按染料反射率校准，并接受同一光照、阴影、显示转换与弱纤维变化；已移除最后把字形替换为固定显示蓝色的步骤。原生文字基准色仍为 `#526e9f`，不同光照下最终显示色会自然变化。
- 电脑仍为 800×1120、24px/1.9、近看占宽约83%，没有重新排版、移动字形或复制一层文字。
- **当前相机保持垂直 Z 轴的正交投影。** 正文区域的几何变化仅沿 Z，因此屏幕 X/Y 与 UV 插值不变，平面 HTML 交互矩阵仍准确。只有空白边缘有细微 X/Y 变化。以后引入倾斜或透视相机时，必须重新处理曲面命中，不能直接沿用此结论。

## 手机

- 作者烘焙复用相同纸材、纸面起伏、UV方向与光照，手机仍只下载两张合计约21KB的背景图，不下发 Three 或 PBR 通道。
- 纤维高通保留 1 倍差值，移除旧的 3.5 倍增强；以 320×187.65625 CSS px 平铺。整纸低频光照只铺一次，末端平滑收敛并与背景尾色衔接，长正文不拉伸或重复窗光。
- 日期、标题和正文以 multiply 与纸面融合，仍是同一份可选择的原生文字。18px/34px、纵向连续阅读与横向切原件逻辑保留。手机 Elma 共用纸面背景，因此背景也随之更新；其字体与排版保持原实现。

## 重建与验证

```powershell
pnpm assets:writing-stock
# 本地开发服务运行时：
pnpm assets:mobile-paper
pnpm check
pnpm build
pnpm test:paper-study
pnpm test:mobile-study
pnpm test:reading-light
pnpm test:study-clarity
pnpm test:elma-study
```

前后截图保存在被 Git 忽略的 `test-results/paper-stock/`。例行截图仍由 `test-results/letter-visual-review/review.mjs` 记录。功能检查与材质观感验收分开；本机 Edge 和手机尺寸模拟不等同于手机真机验收。

本轮验证：类型检查39个文件，0错误/警告；构建成功，保留既有 Three 分包体积提示。信纸42项、手机178项、光照19项、文字清晰度20项、日记69项，共328项通过；最终截图脚本的浏览器错误为空。手机烘焙无白点裁切，WebGL错误为0。实际信纸正文行的日光/柔光对比度约3.44:1/5.12:1，仅代表当前大字样本，不能当作整站无障碍验收。

参考：[原材质及 Approximation 说明](https://ambientcg.com/view?id=Paper001)、[纸张外观实测论文](https://diglib.eg.org/server/api/core/bitstreams/c7d17289-9894-4571-b268-f7846bc3c08c/content)、[PBRT 法线与位移讨论](https://www.pbr-book.org/4ed/Textures_and_Materials/Further_Reading)、[Adobe 材质物理尺寸工作流](https://experienceleague.adobe.com/en/docs/substance-3d-sampler/using/features-and-workflows/end-to-end-physical-size-workflow)。本次采用近似实时纸材，没有实现论文中的完整散射模型。
