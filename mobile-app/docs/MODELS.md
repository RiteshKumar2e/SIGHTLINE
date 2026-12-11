# Networks

Both run on the processor through ONNX Runtime. The app checks size, SHA-256, tensor names, types and shapes before the first use and
refuses a file that differs.

| | Road | Objects |
| --- | --- | --- |
| File | `yolop_live.onnx`, 22,131,955 bytes | `yolox_nano_live.onnx`, 3,647,724 bytes |
| SHA-256 | `a8c459136fd9435e86705a66761532ae1fac83ee4f8dc98ea27fdc8fdecd5220` | `3f4e338c819e1727cc2240696b8354ede1fee76e866a883cd8934f8dfd4b6016` |
| Architecture | YOLOP: CSPDarknet encoder, two segmentation decoders | YOLOX Nano, anchor-free detector |
| Published file | [yolop-320-320.onnx](https://github.com/hustvl/YOLOP/raw/main/weights/yolop-320-320.onnx) | [yolox_nano.onnx](https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_nano.onnx), release 0.1.1rc0 |
| Its SHA-256 | `86d6e8b6dfdef195c061e9bcad82d9487bb5ee1ac4a1cf9a3dc4736657a07369` | `c789161ed43c8269fcd4e67c67eeeb4e80c622da2eb296a20bc6007bd18a0b7d` |
| Licence | MIT | Apache 2.0 |
| Training data | BDD100K, United States | COCO 2017 |
| Input | `images`, float32, 1 x 3 x H x W, sides multiple of 32 | the same |
| Output | `drive_area_seg` and `lane_line_seg`, each 1 x 2 x H x W | `output`, 1 x cells x 85 |
| Long side used | 320 px | 416 px, or 320 px when the phone is slow, warm or saving power |

## How the files were made

The published exports have a fixed square input. The two files here are the same weights, byte for byte, with a free input size. The
vehicle head of YOLOP was removed because the detector covers it. The edit is done by `backend/src/inference/onnx-edit.ts` in the main
project. `tools/export-reference.mts` repeats it and compares the result: both checksums above were reproduced on 11 December 2026.

## Before and after

Road: scaled into the top left of the canvas, rest grey (114), red-green-blue order, divided by 255, normalised with mean
(0.485, 0.456, 0.406) and deviation (0.229, 0.224, 0.225). The published network applies a softmax to two sigmoids; the log-odds undo
that and give a probability from 0 to 1. Road counts from 0.85, lane line from 0.5.

Objects: the same scaling, blue-green-red order, values 0 to 255. Cells of 8, 16 and 32 px are decoded, score is objectness times class,
threshold 0.35, overlap limit 0.45.

Classes used: person, bicycle, car, motorcycle, bus, truck, cat, dog, horse, sheep, cow, elephant. The other 68 COCO classes are ignored.

## Known quality

Measured in the main project on 480 KITTI pictures at 416 px: vehicles 64.7 % found, people on foot 6 of 27, cyclists 13 of 42. The
distances of these two networks were never compared with a reference. Neither network was trained on Indian roads.
