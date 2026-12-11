# MediaPipe runtime and model

This application runs hand recognition on the device. All runtime files and the
model are served from this application's own origin; camera frames are not sent
to a server. Assets load only after the user enables camera interaction.

## Runtime

- Package: `@mediapipe/tasks-vision` **1.2.3**, pinned; Google / MediaPipe authors.
- Source: https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.2.3.tgz
- License: Apache License 2.0; the upstream license is included as `LICENSE`.
- License source: https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE
- Included package files: `vision_bundle.mjs`, `wasm/vision_wasm_internal.js`,
  `wasm/vision_wasm_internal.wasm`. The optional module WASM variant is unused.

## Model

- MediaPipe Gesture Recognizer, float16, version **1**.
- License: Apache License 2.0; see the included `LICENSE`.
- License verification: the model card linked by the official guide is
  https://huggingface.co/litert-community/MediaPipe-GestureRecognizer . It lists
  `apache-2.0`, the same version-1 Google source URL, and the exact SHA-256 below.
  Checked on 2026-12-11. The model bytes are unchanged.
- Original file: https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task
- Official guide: https://developers.google.com/edge/mediapipe/solutions/vision/gesture_recognizer?tab=Web
- Official API: https://developers.google.com/edge/api/mediapipe/js/tasks-vision.gesturerecognizer

## Asset SHA-256

| File | SHA-256 |
| --- | --- |
| gesture_recognizer.task | `97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482` |
| 1.2.3/vision_bundle.mjs | `fb0c02c296f44ce0cc324ba16bd646d8773eb4a7847db4019cc4d0430db7a9b5` |
| 1.2.3/wasm/vision_wasm_internal.js | `2aa5fd3fdd3d8208cd7587df0bb19fb6925c4ea16a76dd025aedc1f64d6a6309` |
| 1.2.3/wasm/vision_wasm_internal.wasm | `225bc06c0f51a9cf31fea0e9e0b0243e9e01fb5ef332cc1a7fa6656dbdfdaabf` |

Vendored on 2026-11-28. Source maps are not required at runtime.
