# 第3档和纸 · 独立手机预览

2026-11-30，用户暂选本色和纸中间第3档，并要求保留现有小样。

- 手机页面：http://127.0.0.1:4321/mobile-washi-mid3/
- 电脑上查看320/390/430手机尺寸：http://127.0.0.1:4321/mobile-washi-preview/
- 原电脑纸材比较页 `/paper-baked-study/`、原手机 `/mobile-study/` 和 `/mobile-preview/` 均保留，不覆盖原素材。

纸纹使用已选Blender Cycles烘焙 `washi-mid3-sun.webp`，参数1.5×、法线0.75。取一个完整原纹理周期，换算成纸白的显示纹理；没有再强化对比。用原图1588×2048的比例保留纹理形态。为匹配电脑原生800px/24px排版与手机18px正文的比例，平铺尺寸设为385.7143×497.4451 CSS px，在320/390/430下不随屏宽改变，也不随正文长度拉伸。

房间光照从共用 `createReadingLight` 和中性纸面单独离线烘焙，只铺一次，尾部平滑衔接。该图不含另一套纸纹、文字、桌面或窗框几何；手机仅下载两个WebP，约416.5KiB，无Three、WebGL、模型或实时法线。来源、参数、源SHA-256、尺寸记录于 `public/assets/study/mobile-washi-mid3/provenance.json`。

手机继续复用现有原生DOM、18px字体、音辞34px行距和横线、同原件纵向连续阅读、左右切换原件、菜单与原件参考。Elma也可在菜单中查看同一纸底，字体与原留白布局仍沿用原实现。手机实际字形取决于设备安装的字体，此处Windows Edge尺寸模拟使用本机字体。

重建：在prototype目录执行 `node scripts/bake-mobile-washi-mid3.mjs`（需要本地开发服务）。验证：`node tests/mobile-washi-mid3.mjs`。截图与报告位于 `test-results/mobile-washi-mid3/`；这是浏览器手机尺寸模拟，不是手机真机验收。

本轮验证：70项通过，包含320/390/430、两栏目、连续阅读/回位、纸纹尺寸、无手机Three请求、预览框实际页，以及保留的原手机版截图平均像素差0。类型检查99个文件0错误/警告/提示，静态构建通过（保留既有Three分包体积提示）。
