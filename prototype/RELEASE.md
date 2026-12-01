# 正式站发布

需要 Node.js 24 与 package.json 指定的 pnpm。

```powershell
pnpm install --frozen-lockfile
pnpm check
pnpm test:reading-core
pnpm test:assets
pnpm build:site
pnpm preview:release
```

预览默认地址为 http://127.0.0.1:4322/。另开终端运行 pnpm test:release；该浏览器测试使用本机 Microsoft Edge。

GitHub Pages 部署 prototype/dist-site。Actions 配置 PAGES_BASE 为仓库子路径。本地可用以下方式验证：

```powershell
$env:PAGES_BASE='/elma-emy/'
pnpm build:site
pnpm preview:release
# 另一个终端
$env:SITE_URL='http://127.0.0.1:4322/elma-emy'
pnpm test:release
```

线上素材已预先压缩并提交，构建不需要本地 content-research、Blender 工程、高清照片源文件或扫描。

- 正文位于 src/content/reading/sources；永久段落 ID、原件分页映射及三语内容不变。
- 照片提供 800px 与 1280px 两档 WebP，按投影尺寸选择。来源署名保留。
- 默认桌面保留原版 3072×2304 WebP，不再次缩放或编码；纸张纹理宽 512px，法线和粗糙度使用无损 WebP。
- 光照保持线性半精度 EXR；光照场缩至 512×384，环境反射缩至 256×128。
- 动画保留原始 60fps 与网格。每帧按 32 位字模式与前帧 XOR 后 gzip，浏览器解压并还原。逐字节校验见 tests/photo-motion-codec.mjs。更新动画可运行 node scripts/compress-motion.mjs /path/to/fall-classic.bin，同目录需有对应 JSON。
- LUT 属于数据贴图，保持原始文件。
- asset-manifest.json 记录所有公开素材的字节数与 SHA-256。替换并验收素材后，执行 node scripts/check-assets.mjs --write 更新清单。

test:release 在全新浏览器上下文中检查九种入口和设备，等到首张照片落稳后统计 navigation 与 resource 的 transferSize，手机阅读保持 3,000,000 字节预算；为恢复原版木桌并提前准备阅读资源，桌面及照片入口预算为 5,000,000 字节；同时覆盖三语、搜索、翻页、栏目切换、重置照片和公开站隐藏扫描入口。JSON 报告及截图位于 test-results/release。

首次可用预算不限制之后逐渐加载全部照片的累计流量；发布目录大小、Git 历史大小和用户下载量分别计算。改变当前文件不会自动删除 Git 历史里的旧素材。
