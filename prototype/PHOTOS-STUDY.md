# 照片页独立小样 · 老版多段动作

默认入口：<http://127.0.0.1:4321/photos-study/>（老版多段）。
试作对照：<http://127.0.0.1:4321/photos-study/?motion=candidate>。
原版入口：<http://127.0.0.1:4321/photos-study/?motion=3>。
右下角“动作版本”可切换，未指定参数时展示老版多段。现有阅读页不参与本次修改。

## 当前默认

原来的六段保持不变，追加前后轻荡、前后半荡、侧倾滑落、翻身落下，现在共十段。落点、镜头和两个独立时间控件沿用老版。

## 试作对照（保留）

新版提供左右、前后、斜向和空中翻面四种动作，默认依次轮换；“下一张动作”可单独选择，当前正在飘落的照片保持原动作。保留镜头、木桌、照片、落点及总体摆放方式，仍从相机上方释放。主运动基于 APW 薄片模型，用较克制的阻尼参数增强滑翔与换向间的减速差异；小幅侧滚、偏航和离面漂移由相对气流、惯性与阻尼驱动。前后／斜向动作改变主摆动轴，结合有效跨度调整气动力时间尺度；翻面使用模型的翻滚状态，允许背面在空中朝向镜头。收尾保留实际正反面朝向，不强制转正。接触阶段采用四角刚体冲量、切向摩擦与残余空气阻力。没有逐渐吸向落点的修正。

这是弱三维气动近似，未用真实相纸实拍标定，也不包含照片之间的碰撞。叠放仍用高度偏移近似。

原版三段 full-mesh 资源与原求解器保留不变。原版镜头距桌面1.6米；21厘米照片从约2.5米高处释放。手机版独立取景与尺寸沿用现有方式。原版保留整段调速，方便比较。

## 独立调节与存档

- 新版飘落时长控制空中段，可调3～10秒，默认5.4秒；触桌后的收稳按源速度播放。因此整段动作比滑块值略长。拖动时保持当前姿态连续。
- 落片间隔独立可调1～20秒，默认7.2秒，表示相邻两张开始下落的时间差。短间隔支持多张同时飘落。
- 两个偏好分别存储，切换版本后保留；原版构图key为`photos-study-v3`，新版为`photos-study-candidate-shapes-v1`，互不覆盖。
- 桌面通常保留16张、手机10张；全部仍在空中时允许暂时超过该数目，避免长时长、短间隔下提前消失。退场只针对已落桌照片。
- 后台暂停、恢复等待完整间隔，静止时停止绘制；减少动态效果与WebGL降级使用淡入。

## 备份与再生成

修改前完整备份：`test-results/photos-study/checkpoints/motion-v3-controls-20261129-213053/`，有SHA256清单与恢复说明，包含旧动作、播放代码及两个独立控件。

原版：使用Blender运行`scripts/bake-photo-fall.py`，依赖`photo_fall_dynamics.py`，输出`fall-motion.json/bin`。
候选：使用Blender运行`scripts/bake-photo-candidate.py`，依赖`photo_fall_candidate.py`，输出`fall-candidate.json/bin`。两者都位于`public/assets/photos-study/`，格式兼容full-mesh v3、60fps、117顶点、stride358。网页仅插值播放。

候选离线轨迹、Blender场景与数值检查位于`test-results/photos-study/candidate/`。

## 验证

`pnpm check`、`pnpm build`。
`node tests/photos-study.mjs`检查原版回归；`node tests/photo-candidate.mjs`检查新动作、版本切换、空中/触桌分段调速、短间隔重叠及减少动态效果。
`node tests/photo-candidate-preview.mjs`生成新旧版电脑和手机分镜，位于`test-results/photos-study/candidate-preview/`。原`photo-motion-preview.mjs`固定使用`motion=3`，保留原版分镜。

检查使用Edge，手机为尺寸模拟；虚拟时钟用于确定性检查，不能代替真机长期验证。

## 2026-11-29 动作形态扩展

第三项落点方案没有变更：桌面／手机预设坐标与最终放置角度沿用上一版，每段仍以常量变换对齐到既定落点。原左右候选的二进制数据保持逐字节一致，原v3资源也保留。修改前另备份于`test-results/photos-study/checkpoints/before-motion-shapes-20261129-215223/`。

`node tests/photo-motion-shapes-numeric.mjs`检查四段插值、接触净空、摆动轴与翻面证据；`node tests/photo-motion-shapes.mjs`检查四种形态在电脑／手机视野中播放及切换。输出在`test-results/photos-study/shapes/`。可以用`?motion=candidate&shape=front-back`或`shape=flip`直接查看。

## 老版多段（当前默认）

按用户选择继续采用v3风格，保留原三段的全部二进制帧不变，附加三段：轻摆滑落、舒缓侧滑、轻倾落桌。仅变化释放倾角、初始侧向速度、初始旋转及小范围无量纲惯量，仍沿用老版μ₁=1.25、μ₂=.25、速度尺度.62和接触算法。没有使用论文参数、翻滚或新增的三维响应。预设落点与摆放角度不变。

默认按六段依次循环，也可在“下一张动作”里单独选择；使用独立构图存档`photos-study-classic-v1`及形态偏好键。两个时间控件保留原行为。原三段入口`motion=3`仍独立可用，试作及论文对照只在各自入口展示。

Blender运行`scripts/bake-photo-classic.py`输出独立`fall-classic.json/bin`，生成时校验原三段字节完全相同；原生成器和资源未改。数值和浏览器结果位于`test-results/photos-study/classic/`。

## 老版特殊动作扩展

老版已有六段逐字节保留，追加四段：前后轻荡、前后半荡、侧倾滑落、翻身落下。前后两段通过校准角惯性响应及阻尼，降低可见往返次数；侧倾动作保留较大的倾斜；翻身动作包含一次平滑的气动力矩脉冲与校准的侧向阻力，在入画后逐渐转出背面。它们属于基于气动模型的视觉动作设计，并非论文推荐参数或经过实拍标定的相纸仿真。采用老版视觉重力尺度和相同照片尺寸，新段使用四角接触，落桌保留实际正反面。

参数与离线计算位于`scripts/photo_fall_classic_special.py`，由`bake-photo-classic.py`一起生成；已有六段仍由原求解器生成，生成器会断言其二进制帧完全相同。预设落点、摆放角度和两项时间控件不变。现在共十段，循环或手动选择都可用。数值／浏览器检查使用`tests/photo-classic.mjs`及`tests/photo-classic-special.mjs`，逐帧证据位于`test-results/photos-study/classic-special/`。

## 当前保留八段

按用户选择，将“轻摆滑落”（soft-glide）和“翻身落下”（turn-over）从老版的选择菜单、手动播放与自动轮换中移除，其余八段保留。资源内原始索引不变，轮换显式使用0、1、2、4、5、6、7、8，防止删项后误播。移除动作的旧链接／偏好自动回到轮换；离线资源仍保留供恢复，不再参与播放。

## 统一木桌、高清照片与电脑端光影

主照片页现在使用阅读页共用的`reading-light.ts`（本次未修改此共享模块），加载`reading-light/wood-*`三张木纹贴图、空桌RGBM间接光、环境反射及AgX显示LUT。桌面扩展到4米后按相同物理纹理密度调整重复与中心偏移。动态相片使用同向实时阴影：电脑4096、手机2048；每帧更新阴影，静止仍停止绘制。动态材质采用有界复用，避免共享光影模块登记的材质不断增长。

照片为`D:/CODEX_file/yorushika_3d_web`中的八张横向风景图，选取原始主图、Stockholm原图及Gotland较大版本，按原相纸2480:1750比例裁切，最大2560像素，不做放大。原始图不改；来源尺寸、路径与SHA256记录在`public/assets/photos-hires/provenance.json`。重建：在prototype目录运行`node scripts/prepare-photo-hires.mjs`。原`prepare-photo-study.mjs`仅用于重建早期扫描裁片，勿用于当前主照片页。

八段已选动作、既定落点和两个独立时间控件保持。照片构图存档改用高清版独立key，避免旧序号与新照片错配。

### 修改前独立副本

入口`/photos-study-saved/`，独立的脚本、样式、动作加载器、旧照片及木桌贴图位于`src/*/photos-study-saved.*`、`src/scripts/photo-fall-motion-saved.ts`与`public/assets/photos-study-saved/`。快照SHA256清单位于该资源目录的`snapshot.json`。第一次打开时复制当前标签的时间偏好与构图，此后使用独立存档键，主页面的视觉调整不会覆盖副本。

验证：`tests/photo-unified-look.mjs`检查桌面／手机／旧副本的实际运行与画面；`tests/photos-study.mjs`继续检查连续播放与资源上限。空中照片沿用共用房间光场近似，并未额外重烘焙三维照明或照片间反射。

## 照片色彩与落片间隙闪动修正

仅照片正面使用0.65的线性曝光校准（在共享AgX肩部转换之前），并降低清漆、环境镜面强度；木桌材质、共享光照模块及整体曝光不变。光影仍作用于相纸，但减少高光把照片底色冲白的情况。

移除按当前落片高度修改整盏灯阴影半径的逻辑，固定为1.5；原先下一张从高处开始时，模糊半径会从1.5跳至19.5，影响已落桌照片的自阴影与接触阴影。修正前后各捕获45帧，确认第二次落片确实开始；原亮度跳变消失，木桌采样区像素差为0。对照和报告位于`test-results/photos-study/color-flash-before/`及`color-flash-after/`。独立副本未改。


## 恢复照片色彩与相纸反光

照片正面局部恢复深木纹副本的 ACES 显示曲线，桌面仍使用共享 AgX LUT。0.65 校准现在只作用于漫反射底色，不再一起压低镜面与清漆反射。针对更强、方向不同的房间光源，将正面粗糙度设为 0.30，清漆 0.18、清漆粗糙度 0.22、镜面强度 0.35，让高光集中而非覆盖整张照片。

照片显式绑定同一个场景反射探针，并复制场景旋转，以便 envMapIntensity=0.18 真正按照片独立生效：Three 在材质未设置 envMap 时使用 scene.environmentIntensity，会覆盖单独的材质强度设置。探针仍由共享光照模块持有与释放。材料池复用这一配置；木桌、共享光照、运动数据、阅读页及独立副本未改。全局阴影半径继续固定为 1.5。

验证：`tests/photo-gloss-preview.mjs` 在同一组八张高清照片上比较当前、深木纹副本与去反射诊断图，并捕获真实飘落帧，确认反射贡献存在；图像位于 `test-results/photos-study/gloss-restore/`。构建与类型检查通过，照片回归 99 项通过；45 帧落片间隙捕获确认第一张到第二张切换无原来的亮度跳变，木桌同位置采样像素差为 0。
