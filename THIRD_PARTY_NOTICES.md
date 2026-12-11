# 第三方资源与许可

根目录的 MIT 许可适用于本项目自有内容。以下第三方资源保留原作者及原许可，不改为 MIT。重新分发时请同时保留相关许可、版权和来源文件。

## MediaPipe SDK

- 作者：Google / MediaPipe contributors。
- 资源：`@mediapipe/tasks-vision` 1.2.3 的 JavaScript 和 WASM，位于 `dist/vendor/mediapipe/1.2.3/`。
- 许可：[Apache License 2.0](dist/vendor/mediapipe/LICENSE)。
- 下载来源、版本及文件校验值：[THIRD_PARTY.md](dist/vendor/mediapipe/THIRD_PARTY.md)。
- 上游：[MediaPipe](https://github.com/google-ai-edge/mediapipe)。

## MediaPipe Gesture Recognizer 模型

- 作者：Google / MediaPipe contributors。
- 资源：float16、版本 1，位于 `dist/vendor/mediapipe/gesture_recognizer.task`，未经修改。
- 许可：[Apache License 2.0](dist/vendor/mediapipe/LICENSE)。
- 官方手势识别文档链接的[模型卡](https://huggingface.co/litert-community/MediaPipe-GestureRecognizer)标明 `apache-2.0`，并记录与 Google 版本 1 下载文件相同的 SHA-256：`97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482`。
- 核对日期：2026-12-11。原始下载地址及各文件校验值见 [THIRD_PARTY.md](dist/vendor/mediapipe/THIRD_PARTY.md)。

## Great Vibes 字体

- 字体设计：Robert Leuschke / Great Vibes Pro Project Authors。
- 资源：`dist/assets/fonts/GreatVibes-Regular.woff`，由固定上游版本的 TTF 转换为 WOFF，未裁剪或重新设计字形。
- 许可：[SIL Open Font License 1.1](dist/assets/fonts/OFL-GreatVibes.txt)。字体不能单独售卖，也不能改以 MIT 授权；随网页分发时保留 OFL 许可。
- 固定版本与转换记录：[GreatVibes-SOURCE.txt](dist/assets/fonts/GreatVibes-SOURCE.txt)。
- 上游：[googlefonts/great-vibes](https://github.com/googlefonts/great-vibes)。

## 配乐与音效

`dist/assets/music/we-wish-you-cheerful.mp3` 是本项目为传统旋律《We Wish You a Merry Christmas》制作的程序合成编曲和录音，未使用第三方录音、乐器采样或其他出版者的现代编曲。项目自制的编曲、录音和合成脚本按根目录 MIT 许可提供；传统旋律本身不因该许可产生新的独占权利。

来源及复现方法见 [音乐说明](dist/assets/music/NOTICE.md)。互动音效由 `dist/celebration-sound.js` 在设备上合成。本许可不授予任何其他歌手、音乐平台或剪辑软件中的歌曲使用权。
