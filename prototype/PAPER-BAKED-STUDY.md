# 独立电脑端烘焙纸面预览

2026-11-30。入口：http://127.0.0.1:4321/paper-baked-study/ 。这是独立实验页，复用电脑信纸的桌面、窗光、几何和原生文字交互；当前 `/paper-study/`、正式阅读与手机页面不选择这些材质。

## 比较方式

- 本色和纸新增五个中间档，默认第三档（1.50×/0.75）。它们在标准1×/0.6与原最低调节档2×/0.9之间细分：第一档1.17×/0.65、第二档1.33×/0.70、第三档1.50×/0.75、第四档1.67×/0.80、第五档1.83×/0.85。用顶部五个按钮逐档比较。
- 原本的2×/4×/6×与0.9/1.8/2.7九种组合仍保留在“较粗的对照参数”内。点“和纸调节”可返回原较粗参数；选中间档时会收起这些参数。旧的带scale/strength参数的链接保留原来含义。
- 补充“和纸标准”独立选项：纹理1×、法线0.6，沿用最初Blender小样的标准参数。它也实际烘焙了日光/柔光两套，固定参数时不显示增强参数为选中状态。可直接访问 http://127.0.0.1:4321/paper-baked-study/?paper=washi-standard 。切回“和纸调节”恢复此前的增强参数。
- 揉皱白纸：原纹理尺度、法线0.6。切换到它时，仅供和纸的参数按钮会禁用；切回和纸保留上次组合。
- 日光和柔光各有一套独立烘焙，共32张。选择参数与光照写入URL，刷新后恢复。默认保留上一版电脑信纸的800×1120、24px/1.9排版；近看时为右侧参数面板留出空间。
- 示例：http://127.0.0.1:4321/paper-baked-study/?paper=washi&scale=6&strength=2.7&light=sun ，或 http://127.0.0.1:4321/paper-baked-study/?paper=crumpled&light=soft 。

## 实际烘焙与来源

`scripts/bake-selected-paper-blender.py` 使用Blender 4.5.9 LTS / Cycles / OptiX，对无字、无纸边、无桌面的平面实际执行 `object.bake(type='DIFFUSE', pass_filter={'DIRECT','INDIRECT','COLOR'})`。原始法线按Non-Color读入，使用和小样一致的切线空间。采用相同方向侧光，柔光提高中性填光并减弱方向光。

每种光照先烘焙法线强度0的平面作标定，再把纸纹的线性亮度除以平面标定亮度，得到纯微观光照因子。纹理编码为 `factor / 2`；0.5代表不改变亮度，最终作为Non-Color数据读取。没有把字、窗框阴影、桌面或纸片轮廓烘焙进纸纹。

和纸的原始纹理覆盖宽度设为90mm，放大2/4/6倍后分别为180/360/540mm；揉皱纸覆盖宽度210mm。这些是展示设定，并非实物测量。取样保留原图长宽比，并围绕原取样区域中心放大。

源文件：

- 和纸：`.research/paper-material-candidates/natural-washi-paper-2k/natural-washi-paper_2k_normalgl.jpg`，Meshy分发、来源ambientCG Paper002（Approximation / CC0）。
- 揉皱白纸：`.research/paper-material-candidates/crumpled-white-paper-2k/crumpled-white-paper_2k_normalgl.jpg`，Meshy分发、来源ambientCG Paper003（Approximation / CC0）。

烘焙母版、PNG与Blender场景位于 `.research/selected-paper-bakes/`。网页32张1536×2150无损WebP及来源报告位于 `public/assets/study/baked-paper/`；运行时按需载入当前组合及另一光照，不一次下载全部组合。可给Blender烘焙命令加 `-- --standard-only` 仅补烘焙标准版，或加 `-- --middle-only` 仅补五个中间档，保留其他组合。

## 网页合成边界

微观光照烘焙叠加在场景显示转换之后、sRGB输出之前，换材质时不再叠加另一套实时法线，避免重复凹凸。纸白、墨迹、纸片厚度与几何投影继续使用现有房间光照。日光/柔光切换加载对应微观烘焙。这是固定方向的混合渲染方案，不能当作随任意光向变化的实时法线或实物高度恢复。

三维场景仍只有一份原生文字正文，不做第二层文字覆盖。缓存并发用选择序号丢弃过时的异步结果；纹理与WebGL资源在退出时清理。

## 复现

在工作区根目录执行：

```powershell
& '.tools/blender/blender-4.5.9-windows-x64/blender.exe' --background --python prototype/scripts/bake-selected-paper-blender.py
python prototype/scripts/prepare-selected-paper-bakes.py
```

在 `prototype/` 运行 `node tests/paper-baked-study.mjs`。检查九种组合及两种照明实际像素差、法线增强后的纹理能量递增、柔光削弱细节、URL恢复、固定排版、真实鼠标选字和Ctrl+C剪贴板、面板避让、静止停绘、旧入口未接入新材质和浏览器错误。截图及报告在 `test-results/paper-baked-study/`。

本轮验证：独立页52项、原电脑信纸42项，合计94项通过，浏览器错误为空。原 `/paper-study/` 同视口截图与接入前的平均像素差为0。类型检查78个文件0错误/警告/提示；静态构建通过，保留项目已有Three分包体积提示。

标准版补充后：独立页58项通过，包含标准参数、日光/柔光、刷新恢复、切回增强参数，以及原页面像素对照；类型检查93个文件0错误/警告/提示，构建通过。新增检查没有修改既有增强版烘焙。

五个中间档补充后：独立页77项通过。实际页面空白纸面的高通对比度逐档增加，且五档均处于标准与原最低调节档之间；日光/柔光、参数URL恢复、原生选字复制及原入口像素检查通过。类型检查96个文件0错误/警告/提示，构建通过。局部截图对照图为 `test-results/paper-baked-study/middle-comparison.png`。
