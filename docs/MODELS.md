# Networks

All run on the processor through ONNX Runtime. `npm --prefix backend run models` downloads the published files and
checks them against the SHA-256 in `backend/src/inference/registry.ts`. The live copies are derived on this machine: the
detection outputs of YOLOP are cut away and the input size is made free. No weight is changed.

| File | Used for | Licence, training data | Median time |
|---|---|---|---|
| `yolop-320-320.onnx` | Road and lanes, two looks (full) | MIT, BDD100K | 564 ms |
| `yolop_live.onnx`, derived | Road and lanes, one look (fast) | MIT, BDD100K | 286 ms at full input |
| `yolox_tiny.onnx` | Objects (full) | Apache-2.0, COCO | 219 ms |
| `yolox_nano_live.onnx`, derived | Objects (fast) | Apache-2.0, COCO | not timed alone |
| `depth_anything_v2_small_q.onnx` | Depth cross-check, optional | Apache-2.0, synthetic and web images | 1688 ms |

Times are from an AMD Ryzen 3 3200U. A complete fast frame took 199 ms in the benchmark (median) and about 300 ms
during live use.

| Source file | SHA-256 |
|---|---|
| `yolop-320-320.onnx` | `86d6e8b6dfdef195c061e9bcad82d9487bb5ee1ac4a1cf9a3dc4736657a07369` |
| `yolox_tiny.onnx` | `427cc366d34e27ff7a03e2899b5e3671425c262ea2291f88bb942bc1cc70b0f7` |
| `yolox_nano.onnx` | `c789161ed43c8269fcd4e67c67eeeb4e80c622da2eb296a20bc6007bd18a0b7d` |
| `depth_anything_v2_small_q.onnx` | `fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d` |

## Input and output

- **Road:** RGB, letterboxed to 320, normalised with the ImageNet mean and deviation. Output: road and lane scores per
  pixel. A pixel counts as road from 0.85. The full mode looks a second time at an enlarged crop around the horizon.
- **Objects:** BGR from 0 to 255, letterboxed to 416. Kept classes: person, bicycle, car, motorcycle, bus, truck, cat,
  dog, horse, sheep, cow, elephant. Score from 0.35, overlap limit 0.45.
- **Depth:** relative and without scale. It is aligned to the road surface nearby, and can only shorten a distance.

## Limits

- No network was trained on Indian roads. There is no class for auto-rickshaws, tractors, carts, potholes or barriers.
- On the installed clip of a mountain road in Uttarakhand the road network found no usable road in any of the 16
  frames checked, so SIGHTLINE gave no advice there.
- Scores are network outputs. They are not probabilities of safety.
- The fast networks were never compared with reference distances.
