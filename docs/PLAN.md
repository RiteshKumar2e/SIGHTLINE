# Development plan and architecture proposal

Written before implementation, 10 December 2026. Kept as a record of the starting position.

## Environment found

- Empty repository, Windows 11, Python 3.10, Node 22, ffmpeg.
- The development machine has an AMD Ryzen 3 3200U (2 cores), integrated Vega 3 graphics and 10 GB RAM.
  No NVIDIA GPU is present. Every latency figure in this repository is therefore CPU-only. The code accepts
  `CUDAExecutionProvider` when `onnxruntime-gpu` is installed, and that path is untested here.

## Research direction

Prior work already covers camera visibility distance limiting vehicle speed (US10668924B2), weather-aware
advisory speed (Gallen et al., 2013) and chance-constrained stopping. The pipeline is not new.

The question we test: **in which domain should a flat-ground camera's range error be calibrated, if the result
has to be a one-sided bound on speed?** We calibrate a one-sided split-conformal margin in inverse distance,
expressed as an equivalent pitch angle, and transfer it through monotone stopping physics.

## Pipeline

frame -> road, lanes, objects, depth -> camera geometry -> clear distance and curvature (inverse domain)
-> one-sided bounds -> stopping and curve constraints -> recommendation and risk state -> temporal guard -> UI

## Decisions

| Decision | Reason |
|---|---|
| ONNX Runtime for inference, no PyTorch at run time | 2-core CPU target, small install |
| YOLOP (MIT), YOLOX-tiny (Apache-2.0), Depth Anything V2 Small (Apache-2.0) | light, permissive, public |
| Friction is a declared scenario | a camera cannot measure tyre-road friction |
| KITTI raw as reference | LiDAR range, true vehicle speed and true future path |
| Missing values are `null` with a reason | a missing measurement must never become zero |

## Order of work

1. Maths engine and tests. 2. Perception adapters. 3. Reference extraction and calibration on KITTI.
4. API and jobs. 5. Interface and identity. 6. Failure tests. 7. Documentation and submission.
