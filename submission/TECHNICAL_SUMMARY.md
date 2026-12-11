# Technical summary

| | |
|---|---|
| Input | One camera, its height and field of view, vehicle speed if available |
| Perception | YOLOP for road and lanes, YOLOX for objects, optional Depth Anything V2. ONNX Runtime on the processor |
| Distance | Flat ground, horizon from lane lines, shortest of road end, object, fog and headlight range |
| Margin | One-sided split-conformal in inverse distance. 523 frames from 28 recordings |
| Speed | `v t + v² / (2 g μ) + 5 m` within the credited distance. t = 2.5 s, μ = 0.40 to 0.35 (IRC) |
| Output | Maximum speed, reason, risk state and data state, or no number |
| System | React, Node.js, Socket.IO, Turso. Windows laptop, Ryzen 3 3200U |
| Live speed | 2 to 4 frames a second. Capture to result 0.9 s median, 2 s at P95 |

**Result on 11 unseen KITTI recordings:** bound held in 71.9 % of frames (95 % interval 56.9 to 83.8 %, target 90 %). 51.4 %
of unsafe speeds found, 59 % of safe speeds flagged. A fixed 50 km/h limit found 5.7 %.

**Not shown:** performance on Indian roads, on a real phone, or in a moving vehicle.
