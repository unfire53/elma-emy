# 木桌音乐台

- 同一份网页内翻照片、音辞和 Elma 日记时复用一个播放器，不会从头播。首次点「♪」才请求音频。
- 「♪」暂停／接着放，播完随机接下一首；一轮播完前不重复。播放器只有一个按钮，音量交给设备控制。
- 环境变量 PUBLIC_DESK_AUDIO_URLS 填逗号分隔的自有或获准公开播放的 HTTPS 音频地址。也可填写站内地址（如 /assets/music/demo.mp3）。只有公开文件 URL，不要填任何访问密钥。请不要把未经许可的原录音放进 public。
- 留空时按钮隐藏、没有任何音频请求。刷新或离开站点不会自动续播。


- 本地档案放在 Git 忽略的 artifacts/local-music/albums；运行 node scripts/preview-music-local.mjs 只监听 127.0.0.1:4402。该预览只读取 03-ongaku 和 04-elma 中形如 01 - 曲名.mp3 的已编号音频；前两张迷你专辑不进入任何歌单。
- 切页不断掉当前歌曲；播完后，根据当时页面选下一首。音辞和 Elma 各自使用自己的专辑，照片首页合并。缺专辑时不跨专辑补位。

- Cloudflare 私有桶与 Worker 防盗链音源的可选部署、测试及授权边界见 [音乐 Worker](desk-music-worker.md)，默认不启用。
