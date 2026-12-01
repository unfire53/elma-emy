# 首屏优化验收（2026-12-02）

发布目录：484 个文件，8987201 字节。
保留 WebP 作为兼容回退，因此新增 AVIF 后目录体积增加约 0.62 MB，但常用浏览器单次只下载选中的一种格式。

首次打开实测：

- desktop photos：1.543 MB
- desktop letters：0.871 MB
- desktop elma：0.927 MB
- desktop about：0.732 MB
- mobile photos：1.604 MB
- mobile letters：0.25 MB
- mobile elma：0.321 MB
- mobile about：0.111 MB

照片首屏因随机照片和后台预加载时序略有波动；阅读翻页新增下载为 0 字节。

优化：隐藏纸面在初始化时不请求贴图；桌面木纹同分辨率 AVIF 620,954 字节，相对 988,298 字节 WebP 节省 37%，PSNR 42.02 dB。保留 WebP 回退。阅读数据、纸张、照片、动画分辨率均未降低。

类型检查、构建及 10 种发布入口检查通过，包括直接阅读禁用 WebGL、三语、搜索、翻页、续读、近看、栏目切换、照片重置。
