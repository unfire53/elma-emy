# 正式站发布（2026-12-02 夜间整合）

照片页使用 3D 下落动画与实时软阴影；每张照片完成回弹后保持 120 ms，再以 300 ms 渐变切换到平滑投影。照片叠放的遮挡保留实时阴影，静止时复用缓存。

音辞与 Elma 使用 2D 烘焙暖纸、可选择正文与手机提亮层，直接进入阅读页不启动 WebGL。Elma 电脑版保留深色书壳、纸叠、中缝，以及左右页近看。照片页白色夜鹿 Logo、轮廓阴影和阅读入口已整合。

构建：`pnpm check`、`pnpm test:reading-core`、`pnpm test:assets`、`pnpm build:site`。
预览：`pnpm preview:release`；浏览器验收：`pnpm test:release`。
发布目录为 `prototype/dist-site`。GitHub Pages 子路径继续使用 `PAGES_BASE`。

照片、桌面及光照沿用已压缩素材。动画采用无损帧 XOR + gzip；解码器和公开素材 SHA-256 校验保留。公开版继续隐藏扫描入口。

远程 main 分支通过 GitHub Actions 构建并发布到 GitHub Pages；发布状态以对应提交的 Actions 结果为准。
