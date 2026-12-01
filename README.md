# 音辞与 Elma · 精简公开站

包含照片、音辞书信、Elma 日记／回忆和三语阅读功能。此版本可以独立构建；正文和线上所需素材均在仓库中。

在 prototype 中执行：

```powershell
pnpm install --frozen-lockfile
pnpm check
pnpm test:reading-core
pnpm test:assets
pnpm build:site
pnpm preview:release
```

部署目录为 prototype/dist-site。GitHub Actions 负责生成 GitHub Pages 子路径，图片与动画无需在 CI 中重新压缩。

支持的页面为首页、/site/、/site/letters/、/site/elma/ 和 /site/about/。公开站没有原件扫描入口；物理分页和原文锚点保留在阅读核心中。

原始素材、其他灯光方案、扫描和实验页面保留在本地完整版中。仓库中的旧研究说明、辅助脚本是历史参考；正式构建和启动以本文件、prototype/RELEASE.md 为准。

优化结果、范围与验收口径见 [体积报告](prototype/SIZE-REPORT.md)。照片与文字来源见网站“关于”页面以及素材清单，原有署名保留。
