# Recordings

| Recording | Used for | Licence |
|---|---|---|
| KITTI raw, 31 recordings from Karlsruhe, 2011 | 20 for development and calibration, 11 for the single confirmation | CC BY-NC-SA 3.0 |
| KITTI 0028 clip, with GPS speed | Demonstration. It is part of the calibration data, so it proves nothing | CC BY-NC-SA 3.0 |
| Mountain bend, Uttarakhand, by Shyamal, Wikimedia Commons | Demonstration of Indian terrain | CC0 |
| Night fog, dashcam, by Renato Lozinšek | Demonstration of night and fog | CC BY 3.0 |

`npm --prefix backend run samples` installs the last two. The KITTI clip is made with
`experiments/tools/make_kitti_sample.py` and is not redistributed. KITTI allows non-commercial use only, so a commercial
version needs its own calibration data.

**Reference values in KITTI:** laser range along the true future path for clear distance, the GPS and inertial unit for
speed and curvature. Frames where the laser could not settle the true distance are marked as not informative.

## Considered

| Dataset | Content | Why it is not used for the margin |
|---|---|---|
| IDD | About 10,000 images from Indian roads, 34 classes | No distance reference. Best candidate for training a road network. Registration needed |
| BDD100K | 100,000 videos, United States | No distance reference. YOLOP was trained on it, so it cannot test YOLOP |
| D2-City | Over 10,000 dashcam videos, China | No distance reference |
| Foggy Cityscapes | Synthetic fog on Cityscapes | Registration needed. We put synthetic fog on KITTI instead |
| ACDC | About 4,000 images in fog, night, rain and snow | No distance reference along the road |

Sizes are those given by the publishers. Read the licence again before any use. **None of these contains a measured
stopping sight distance.** KITTI does not either. We derive a clear distance from its laser.

**What is missing:** an Indian rural recording with reference distances. [PILOT_PLAN.md](PILOT_PLAN.md) describes how to
collect one.
