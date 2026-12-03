# Third-party notices

Winglab+ is built on other people's work. This page lists what ships inside the downloads, and where each piece comes from.

## Inside the app

| What | Version | Licence | Where it comes from |
|---|---|---|---|
| Electron (with Chromium and Node.js) | 45.4.1 | MIT; Chromium and its parts under BSD-style and other licences | https://github.com/electron/electron |
| FFmpeg | 6.1.1 | GPL v3 | https://ffmpeg.org, packaged by [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) 5.3.0 |
| TensorFlow.js | 4.22.0 | Apache-2.0 | https://github.com/tensorflow/tfjs |
| COCO-SSD object detector (code and model) | 2.2.3 | Apache-2.0 | https://github.com/tensorflow/tfjs-models |
| MediaPipe Tasks Vision (code and gesture model) | 1.1.1 | Apache-2.0 | https://github.com/google-ai-edge/mediapipe |
| MobileNet V2 image backbone | alpha 0.50, 224 × 224 | Apache-2.0, as published with Teachable Machine | Google's Teachable Machine model storage; see [PROVENANCE.md](src/winglab/public/model/PROVENANCE.md) |
| React and React DOM | 18.3.1 | MIT | https://github.com/facebook/react |
| three.js | 0.180.0 | MIT | https://github.com/mrdoob/three.js |
| Lucide icons | 1.48.0 | ISC | https://github.com/lucide-icons/lucide |
| ws | 8.x | MIT | https://github.com/websockets/ws |
| Silk background, from React Bits | | MIT with the Commons Clause, © 2026 David Haz | https://reactbits.dev; licence in [src/winglab/web/vendor](src/winglab/web/vendor/REACT-BITS-LICENSE.md) |

Electron's own licence, and the full list of licences for Chromium, are in every download as `LICENSE.electron.txt` and `LICENSES.chromium.html`.

### FFmpeg

Winglab+ uses FFmpeg for one thing: turning the Tello's video stream into pictures. It runs FFmpeg as a separate program and does not change it.

- The Windows download carries the 6.1.1 “essentials” build from https://www.gyan.dev/ffmpeg/builds/. Its source is https://github.com/FFmpeg/FFmpeg/commit/e38092ef93.
- The Mac downloads carry the FFmpeg 6.1.1 builds that ffmpeg-static provides for macOS: from https://evermeet.cx/pub/ffmpeg/ for Intel Macs and https://osxexperts.net for Apple-chip Macs, as the [ffmpeg-static README](https://github.com/eugeneware/ffmpeg-static#sources-of-the-binaries) sets out.

FFmpeg is free software under the GNU General Public License, version 3: https://www.gnu.org/licenses/gpl-3.0.html. You may copy, study and change it under that licence. FFmpeg's source is at https://ffmpeg.org/download.html.

## Used to build it, but not shipped

esbuild (MIT), electron-builder (MIT) and TypeScript-flavoured React source. See `package.json` for exact versions.

## The website and videos

- The videos were recorded from the real app by the scripts in `video/`. FFmpeg cut them together.
- The narration is a computer-generated voice, made with ElevenLabs.
- The website uses the fonts already on your computer and loads nothing from anywhere else.

## Names

Winglab+ is not affiliated with DJI, Ryze Tech or Google. Tello is a trademark of its owner. Teachable Machine is a Google project.
