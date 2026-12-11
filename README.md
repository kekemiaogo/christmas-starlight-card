# 一封星光 · 圣诞贺卡

用粒子圣诞树、飘雪和手势，把一份祝福送给朋友。

[在线体验](https://christmas-starlight-2782.huedyew32.chatgpt.site/) · [GitHub 源码](https://github.com/kekemiaogo/christmas-starlight-card) · [完整功能说明](docs/FEATURES.md) · [MIT 许可](LICENSE)

纯 HTML、CSS、JavaScript 静态网页，无构建步骤，无需 API Key、账号系统或数据库。页面、字体、配乐和手势识别资源均随源码提供。

## 直接制作一张贺卡

1. 打开在线体验，选择颜色、飘雪和星光浓度，填写收件人、祝福与署名。
2. 点击“装扮好了去预览”查看效果。
3. 点击“送出贺卡”，专属链接就会复制到剪贴板，再粘贴给朋友。

朋友打开链接会看到定制的贺卡，可以点击互动，也可以主动允许摄像头后使用手势。只想制作贺卡时，直接使用网页即可。

## 朋友想改代码、发布自己的版本

### 本地运行

下载并解压仓库，或通过 Git 克隆。在项目目录运行：

```sh
git clone https://github.com/kekemiaogo/christmas-starlight-card.git
cd christmas-starlight-card
python3 -m http.server 8000 --directory dist
```

如果已经下载并解压，直接进入解压后的项目目录，运行最后一行即可。

用浏览器打开 <http://localhost:8000>。不需要安装 npm 依赖。请使用本地服务器；直接双击 HTML 会限制模型、音乐及摄像头功能。

### 部署到 GitHub Pages

仓库已提供自动部署配置 [pages.yml](.github/workflows/pages.yml)，只发布 `dist/`。

1. 登录 GitHub，在本仓库点击 **Fork**，保留默认分支 `main`，获得自己的仓库。
2. 在自己的仓库中打开 **Actions**；如果提示工作流未启用，按提示启用。
3. 打开 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
4. 回到 **Actions → Deploy to GitHub Pages → Run workflow**，选择 `main` 并运行。
5. 工作流成功后，在 **Settings → Pages** 查看自己的网址。以后向 `main` 推送修改会自动更新。

通常网址为 `https://你的用户名.github.io/你的仓库名/`。分享链接会自动使用当前网站地址，保留仓库子路径，无需修改原站域名。

也可以把 `dist/` 整个目录部署到其他支持 HTTPS 的静态托管服务。需要保留目录内的 JS、字体、音乐、WASM 和模型文件，不能只上传 `index.html`。

部署流程参考 [GitHub Pages 官方文档](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。实际网站发布后，请在收礼人的设备上检查开卡、音乐、复制链接和摄像头授权。

## 修改自己的版本

| 想改什么 | 文件 |
| --- | --- |
| 默认收件人、署名、祝福、配色 | `dist/app.js` 顶部的 `defaults` |
| 页面文案、按钮与结构 | `dist/index.html` |
| 颜色、布局和按钮样式 | `dist/style.css` |
| 圣诞树与粒子动画 | `dist/particles.js`、`dist/card-particles.js`、`dist/magic-effects.js` |
| 识别规则与摄像头 | `dist/gesture-patterns.js`、`dist/gestures.js` |
| 分享链接编码与校验 | `dist/share.js` |
| 配乐播放、音量联动 | `dist/christmas-music.js` |

浏览器会优先读取自己之前保存的草稿；修改 `defaults` 后仍显示旧文字时，可使用无痕窗口检查，或清除本站的本地存储。

配乐是本项目程序合成的器乐版本。可选的复现脚本为 `scripts/music/render_cheerful_christmas.py`，需要 Python、NumPy、SciPy 和 FFmpeg；日常使用和部署不需要这些依赖。替换音乐时，请使用自己有权在网页中公开传播的音轨。

## 分享、隐私与设备要求

- 分享内容编码在 `#card=` 链接片段中，不需要服务器存储。复制后的链接是独立快照，后续修改草稿不会改变它。
- 链接内容没有加密，持有完整链接的人可以查看祝福，已经发出的链接无法远程撤回。不要写入敏感信息。
- 草稿保存在当前浏览器。收礼链接不会读取或覆盖收礼人的本机草稿。
- 摄像头画面只在设备上识别，代码不上传画面、不请求麦克风。启用摄像头仍需浏览器授权。
- 摄像头需要 HTTPS 或本机 `localhost`。内置浏览器、系统权限、光线及设备性能会影响识别；遇到限制可用系统浏览器打开，也可继续点击互动。
- 手势资源约 23 MB，首次开启需要加载。音乐首次播放需要用户点击，并受浏览器自动播放规则约束。

## 开发检查

安装 Node.js 20 或更新版本后，在项目根目录运行：

```sh
node --test tests/sharing.test.cjs
```

检查覆盖链接中文与表情往返、输入边界、快照、草稿隔离、收礼入口及互动流程。测试使用带仓库子路径的示例域名。真实摄像头和 Canvas 画面需要在浏览器与设备上实测。

## 开源许可

项目自有代码、文档、程序合成的编曲和录音采用 [MIT License](LICENSE)，允许修改、再发布和商用，需保留版权与许可声明。

第三方资源继续遵循各自许可：MediaPipe SDK 和手势模型为 Apache 2.0，Great Vibes 字体为 SIL OFL 1.1。它们的许可及来源记录随仓库保留，详见 [第三方声明](THIRD_PARTY_NOTICES.md)。仓库未包含 Bruce Ng 的歌曲或任何从剪辑软件、网易云提取的录音。
