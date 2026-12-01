# 精选 3D 资产库

正式网页发布：参见 [发布说明](prototype/RELEASE.md)。在 `prototype` 执行 `pnpm build:site`，部署生成的 `dist-site`；历史小样继续保留在开发环境。

网页整合入口已接通：[整合说明](prototype/SITE-INTEGRATION.md)，本地打开 <http://127.0.0.1:4321/site/>。照片、音辞与 Elma 共用持久桌面，支持三语正文和电脑／手机阅读；保留所有历史小样。

整理日期：2026-11-28。源项目：`D:\CODEX_file\yorushika_3d_web`。

新增 [统一日光静物场景](scenes/unified-daylight/README.md)：木桌、已选和纸、高清相片、咖啡杯碟与单枝冰岛罂粟，在同一个可编辑 Blender 场景下调光；附全景、俯视与材质近景。整合版网页已使用该场景的派生资源，旧实验继续保留各自实现。

阅读交互原型已放在 [prototype](prototype/README.md)：支持音辞与 Elma 的电脑全貌/近读和手机重排/翻页，仅使用本地 Git 管理。设计依据见 [设计文档](docs/website-design.md) 与 [技术设计](docs/website-technical-design.md)。

已看过成品预览、检查模型分件与材质，精选 **22 个独立可编辑 Blender 资产包**（含1.6×1.2米橡木桌板，不含桌腿），另收 **通用 CD 盒 GLB**、**信封信纸网页 GLB**，以及橡木、胡桃木、纸张材质和房间反射探针。

最值得优先使用：象牙信封与折叠信纸、钢笔与墨水瓶、磁带、咖啡杯碟、玻璃水杯、冰岛罂粟。它们细节完整，适合书桌静物、信件交互和近景展示。八种精修花也分别拆出，方便重新组合。

## 先看预览

![主要物件对比](previews/candidate-review.jpg)

![精修花库](previews/flowers-review.jpg)

## 独立模型

| 资产 | 建议 | 文件 |
| --- | --- | --- |
| 象牙色信封 | 优先 | [模型](models/ivory-envelope/ivory-envelope.blend) · [预览](models/ivory-envelope/reference.jpg) |
| 可折叠信纸 | 优先 | [模型](models/foldable-writing-sheet/foldable-writing-sheet.blend) · [预览](models/foldable-writing-sheet/reference.jpg) |
| 深蓝钢笔 | 优先 | [模型](models/fountain-pen/fountain-pen.blend) · [预览](models/fountain-pen/reference.jpg) |
| 玻璃墨水瓶 | 优先 | [模型](models/glass-inkwell/glass-inkwell.blend) · [预览](models/glass-inkwell/reference.jpg) |
| 带茎双雏菊 | 优先 | [模型](models/daisy-sprigs/daisy-sprigs.blend) · [预览](models/daisy-sprigs/reference.jpg) |
| 磁带 | 优先 | [模型](models/cassette/cassette.blend) · [预览](models/cassette/reference.jpg) |
| 咖啡杯碟·实拍拉花 | 优先 | [模型](models/coffee-photo-rosetta/coffee-photo-rosetta.blend) · [预览](models/coffee-photo-rosetta/reference.jpg) |
| 咖啡杯碟·程序化拉花 | 优先 | [模型](models/coffee-procedural-rosetta/coffee-procedural-rosetta.blend) · [预览](models/coffee-procedural-rosetta/reference.jpg) |
| 厚底玻璃水杯 | 优先 | [模型](models/water-glass/water-glass.blend) · [预览](models/water-glass/reference.jpg) |
| 冰岛罂粟 | 优先 | [模型](models/iceland-poppy/iceland-poppy.blend) · [预览](models/iceland-poppy/reference.jpg) |
| 蓝花枝 Heliophila | 推荐 | [模型](models/heliophila-sprig/heliophila-sprig.blend) · [预览](models/heliophila-sprig/reference.jpg) |
| 长春花枝 | 备选·卡片叶瓣 | [模型](models/periwinkle/periwinkle.blend) · [预览](models/periwinkle/reference.jpg) |
| 两片蕨叶 | 备选·卡片叶瓣 | [模型](models/fern-fronds/fern-fronds.blend) · [预览](models/fern-fronds/reference.jpg) |
| 樱花 | 推荐 | [模型](models/cherry-blossom/cherry-blossom.blend) · [预览](models/cherry-blossom/reference.jpg) |
| 单朵雏菊 | 推荐 | [模型](models/common-daisy/common-daisy.blend) · [预览](models/common-daisy/reference.jpg) |
| 重瓣牡丹 | 推荐 | [模型](models/double-peony/double-peony.blend) · [预览](models/double-peony/reference.jpg) |
| 栀子花 | 推荐 | [模型](models/gardenia/gardenia.blend) · [预览](models/gardenia/reference.jpg) |
| 向日葵 | 推荐 | [模型](models/sunflower/sunflower.blend) · [预览](models/sunflower/reference.jpg) |
| 百合 | 推荐 | [模型](models/lily/lily.blend) · [预览](models/lily/reference.jpg) |
| 薰衣草花枝 | 推荐 | [模型](models/lavender/lavender.blend) · [预览](models/lavender/reference.jpg) |
| 满天星花枝 | 推荐 | [模型](models/babys-breath/babys-breath.blend) · [预览](models/babys-breath/reference.jpg) |
| 橡木桌面 | 推荐 | [模型](models/oak-tabletop/oak-tabletop.blend) · [预览](models/oak-tabletop/reference.jpg) |
| 通用 CD 盒与光碟 | 推荐·CC0 原模型 | [GLB](models/cd-jewel-case/cd-jewel-case.glb) · [说明](models/cd-jewel-case/README.md) |
| 信封与信纸网页版 | 优先·带 morph | [GLB](web/stationery.glb) · [说明](web/README.md) |

每个 `.blend` 仅包含对应物件、原材质和必要依赖，贴图已打包，可独立移动到其他目录使用。以 Blender 4.5.15 整理，集合已标为 Asset，可直接 Append 或加入资产库。用 `AssetRoot` 移动整体；单位为米，原始比例保留，整体已移到原点附近、底部 Z=0。

独立文件保留原始几何、材质节点和已有折叠动作。查看原场景效果用随包预览；重新渲染时需布置自己的灯光和相机。玻璃折射、薄瓣透光和程序化纸纹在 Blender/Cycles 中最完整，转 GLB 还需单独适配材质。长春花、蕨叶采用透明裁切卡片，更适合中景；极近景优先选实体花瓣的冰岛罂粟或精修花库。

## 材质

- [浅色橡木](materials/oak-wood-planks/README.md)：8K 颜色、4K OpenGL 法线与粗糙度，首选桌面。
- [Paper001 纸张](materials/paper001/README.md)：2K 颜色、法线、粗糙度、高度，适用信封和纸面。
- [暖胡桃木](materials/walnut-veneer/README.md)：4K PBR 三图，适合深色桌面。
- [网页轻量贴图](materials/web-lite/README.md)：项目现有缩图，可用于后续网页制作。
- [房间反射探针](materials/environment/README.md)：EXR 仅作为窗边房间反射，不是通用天空 HDRI。

## 来源与核验

[SOURCES.md](SOURCES.md) 汇总来源及已有许可记录。`models-manifest.json` 记录每件模型的原工程、原物件名、尺寸、图片和提取方式；`verification.json` 记录独立文件复开检查；`file-manifest.json` 记录包内文件的 SHA-256 与字节数。

原项目和原始 `.blend` 未被覆盖。未收录绑定原照片摆位/UV的光照缓存、重复试验工程和软件安装包。“台灯”版本只有画外灯光，没有台灯实体模型。
