# 正式站发布

在 `prototype` 目录执行：

```powershell
pnpm install --frozen-lockfile
pnpm check
pnpm build:site
pnpm preview:release
```

打开 http://127.0.0.1:4322/。另开终端运行 `node tests/release.mjs`，验证精简包的电脑／手机阅读、两档照片、压缩动画播放及原件扫描。

部署目录为 `prototype/dist-site`；`dist` 是包含历史实验的完整构建。正式包只保留首页、`/site/`、阅读 API、依赖脚本和所需素材。`pnpm dev` 继续提供所有实验；原根目录阅读器保留在 `/legacy/`。

打包脚本从现有素材生成最大 1600px／WebP 85 和 2560px／WebP 90 两档照片。电脑 DPR 大于 1.5 使用高清档，其他设备使用普通档。原图、历史小样及纸纹／光照贴图不覆盖。动画以显式 gzip 文件交付，浏览器通过 DecompressionStream 解压；若服务器设置 Content-Encoding、fetch 已自动解压，则通过文件头识别并直接使用。两种静态托管方式均可。

## GitHub Pages

仓库：https://github.com/unfire53/elma-emy

网站：https://unfire53.github.io/elma-emy/

仓库的 Settings → Pages → Build and deployment → Source 使用 **GitHub Actions**。`.github/workflows/pages.yml` 在推送 `main` 后自动检查代码、运行阅读核心测试、生成精简包并发布。构建根据 Pages 返回的 `base_path` 自动适配仓库子路径；后续推送无需手工上传 `dist-site`。

在本地验证相同子路径：

```powershell
$env:PAGES_BASE='/elma-emy/'
pnpm build:site
pnpm preview:release
```

另开终端，在 `prototype` 执行：

```powershell
$env:SITE_URL='http://127.0.0.1:4322/elma-emy'
node tests/release.mjs
```

测试覆盖首页、子路径栏目导航及刷新、两档照片、gzip 解压播放、电脑／手机阅读与原件扫描。普通本地开发不设置 `PAGES_BASE`，仍然使用根路径。

`dist`、`dist-site`、`renders` 和测试截图不进入 Git；研究正文 `content-research` 是构建输入，需要保留。Blender 工程沿用各场景目录中的忽略规则。
