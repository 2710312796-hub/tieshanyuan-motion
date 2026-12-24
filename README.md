# 铁山园 · Motion Studio

[打开铁山园动作工作室](https://2710312796-hub.github.io/tieshanyuan-motion/)

使用 Three.js 在浏览器预览角色动画。点击「试用示例」体验视频动捕，或导入单人全身视频。导入的视频在浏览器中处理，不会上传到网站。

角色模型、贴图等素材的权利归原权利人所有。

## 本机预览

下载 ZIP 并解压，打开包含 index.html 的文件夹。在该目录打开终端，有 Python 3 的 Windows 电脑运行 `py -3 -m http.server 8080 --bind 127.0.0.1`，macOS 或 Linux 用 `python3 -m http.server 8080 --bind 127.0.0.1`。在 Edge 或 Chrome 里访问 [本地预览](http://127.0.0.1:8080/)。完成后按 Ctrl+C 停止。

也可以放到需要登录的静态文件服务器。保留相对路径，使用 application/wasm、text/javascript 和 video/mp4 正确提供 WASM、MJS 和视频。需要 WebGL 2 与 WebAssembly。

## 操作

1. 点击角色头像。行走回放使用 UE5 骨骼与 Chaos Cloth 采样数据，已处理成原地循环。待机使用模型自带动画。
2. 点击「试用示例」重新识别校园步行短片，或导入自己的单人全身视频。建议正面、固定机位、无遮挡。每次处理前 30 秒，24 次/秒。状态显示实际检测到人体的帧数。识别及导出在浏览器内完成，不上传用户视频。
3. 动捕可切换角色、显示原片和骨骼、调速与逐帧检查。角色保持在舞台中心。单目估计会有误差，缺失帧沿用相邻姿势。此模式不追踪手指、表情或真实布料，裙摆采用近似的腿部避让。
4. 导出 GLB 可保存带骨骼、贴图和一个动作的角色。WebM 录制当前舞台和播放速度，不含声音，录制期间请保持标签页可见。浏览器性能会影响录制帧率。

## 来源

- 角色模型与贴图 © Bushiroad Games & CraftEgg，来自项目已有 MyGO 文件。示例为铁山园校园行走画面。未包含完整 UE 工程。
- [Three.js r175](https://github.com/mrdoob/three/tree/r175) 与加载、控制和导出组件，见 [MIT](lib/THREE-LICENSE.txt)。调整了加载器的相对导入路径。
- [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.22-rc.20250304) 与 [Pose Landmarker Lite](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker)，见 [Apache 2.0](lib/APACHE-LICENSE.txt)。模型和依赖随站点提供。
