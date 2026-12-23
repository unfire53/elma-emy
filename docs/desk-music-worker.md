# 木桌音乐：Cloudflare R2 + Worker（可选授权音源）

本模块仅为技术实现，默认关闭；未创建/配置任何线上账户、未上传专辑、未部署 Worker、未发布网站。已购买的专辑、会员和本地个人欣赏权限**不等于**在公开网站播放完整录音的授权。只有明确获得网站公开传播授权的音源才能使用下述公网部署。不能以防盗链替代版权授权。原专辑音频只留在 Git 忽略的本地目录，不进入 app/public、GitHub Pages、Git 提交或本测试。

## 结构

- GitHub Pages 继续提供静态网页，保留目前播放器、单次主动播放、按栏目随机播放、栏目切换不中断。
- 私有 R2 Standard 桶只绑定到 Worker，不开启 r2.dev，不绑定公开 R2 自定义域名。
- Worker 只允许读这 28 个精确路径：/__desk_music/letters/01.mp3 至 14.mp3，及 /__desk_music/elma/01.mp3 至 14.mp3；不会公开目录或其他专辑，也没有上传接口。
- 前端 Worker 模式设置 audio.crossOrigin=anonymous；严格校验 Origin 与 Referer 的 origin 都与配置相符，GET/HEAD/OPTIONS、单段 Range 与 206/416、允许来源的 CORS、禁止公开缓存、每 CDN 区域/IP 的近似限流。
- 该机制用于减少外站直接热链，不是身份校验、DRM 或绝对防下载。浏览器跨域默认 Referer 只保留 origin，因此 GitHub Pages 同一 host 的其他 repo 也属于同一 origin；脚本或非浏览器客户端能伪造这些头。公开视频访客可获取音频。不能将任何 Worker 密钥放到前端；本实现不需要客户端密钥。若浏览器的隐私设置删除 Referer，将停止播放而不是放宽检查。

## 本地测试（生成的静音 MP3，不读取用户音乐）

在项目根 PowerShell：

    Set-Location app
    node --test music-worker/worker.test.mjs
    node music-worker/browser.test.mjs

单元测试使用内存 R2 模拟；浏览器测试拦截全部网络：真实播放器代码在 Edge 中使用生成的音频验证跨域、进度 Range/206、栏目切换与播完自动按新栏目选歌；不会连接 R2 或任何站点，也不依赖正式构建产物。已有本地预览 scripts/preview-music-local.mjs 不受影响。

## 未来获得授权后的部署步骤（目前不要执行）

1. 在 Cloudflare Dashboard 创建私有 Standard 桶 elma-emy-desk-music。检查 Public access 为 Disabled；r2.dev 和自定义域名均不要开放。
2. 仅将已明确授权的 28 个 MP3 对应上传到键 letters/01.mp3 ... letters/14.mp3 和 elma/01.mp3 ... elma/14.mp3。不要上传原始专辑目录或把音频放进公开仓库；不要提供额外曲目。
3. 使用 Wrangler 4.36 或以上版本，在 Cloudflare 登录后进入 app/music-worker。检查 wrangler.toml 中的 AUDIO_ALLOWED_ORIGINS（目前仅 https://unfire53.github.io），必要时修改为实际站点完整 origin；不要使用 *，不要将路径拼在 origin 后。若在账户中存在相同限流 namespace ID，改用唯一整数。AUDIO_PUBLIC_ENABLED 默认为 false，必须先确认授权和存储配置，再明确改为 true。
4. 运行 wrangler deploy（账户操作需本人授权）。Worker 可使用 workers.dev 子域，不必迁移 GitHub Pages。无需在浏览器放任何 R2 凭据。检查 Worker 实际路径的直接/外站请求拒绝、授权站点含 Origin 和 Referer 的 GET/Range 成功、未列出的键和上传请求拒绝。限制 Worker Free 套餐以避免无意付费；超额应接受播放不可用。
5. 最后，GitHub 仓库 Settings → Secrets and variables → Actions → Variables 设置 PUBLIC_DESK_AUDIO_WORKER_URL 为 Worker 的 HTTPS origin（仅域名，例如 https://elma-emy-desk-music.example.workers.dev，非密钥、非签名链接，不含路径或查询参数）。Pages 构建会在音辞栏目生成 letters 的 14 首、Elma 栏目生成 elma 的 14 首，照片栏目混播两者；不设置该变量则保持原有授权音源配置，默认隐藏按钮且没有音乐请求。
6. 本地公开构建可配置 $env:PUBLIC_DESK_AUDIO_WORKER_URL='https://实际已批准的Worker域名'。未授权前不设置。取消公开播放时将 Worker 的 AUDIO_PUBLIC_ENABLED 改回 false、重新部署 Worker，并移除该 GitHub Actions 变量后重新构建静态页；保持桶私有。

## 费用和限制

Cloudflare Workers 免费 100,000 请求/日、R2 Standard 每月 10 GB-month 存储、100 万 Class A、1,000 万 Class B 操作免费，R2 出口流量免费。每次浏览器 range 可能会产生 HEAD/GET 两次 R2 Class B；限流依 CDN 节点/IP 近似执行，不是精确全局人数或每日总请求限制。请检查 Cloudflare 账户计划及最新计价；R2 创建可能要求绑定结算方式。若不具备公开播放权，优先使用官方嵌入或流媒体链接。

官方文档：
- https://developers.cloudflare.com/r2/buckets/public-buckets/
- https://developers.cloudflare.com/r2/api/workers/workers-api-usage/
- https://developers.cloudflare.com/workers/examples/hot-link-protection/
- https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
- https://developers.cloudflare.com/r2/pricing/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://www.ncac.gov.cn/xxfb/flfg/flfg_532/202103/t20210309_50530.html
