# From a picture to a distance

Calculating the speed is described in [SAFE_SPEED_METHODOLOGY.md](SAFE_SPEED_METHODOLOGY.md), the margin in
[UNCERTAINTY_MODEL.md](UNCERTAINTY_MODEL.md). This page covers what happens before, in `backend/src/vision`.

1. **Camera.** A pinhole camera at height h above flat ground. An image row gives `ρ = tan(angle below the horizon) / h`.
   Focal length comes from a calibration or from the field of view.
2. **Horizon.** The point where two lane lines meet, as the median of the last 15 values, at most 4 degrees away from
   the configured horizon. Without two lines the configured value is used.
3. **Light and air.** Brightness separates day, dim and night. In daytime fog, visibility is found from the point where
   brightness changes fastest below the horizon (after Hautière and others, 2006), as the distance with 5 % contrast.
   At night the distance ends at an assumed headlight range of 40 m.
4. **Bend.** A curve fitted to lane lines, or to the middle of the road when there are none.
5. **Clear distance.** Inside a corridor 2.4 m wide along that curve, the nearest of: the end of visible road, an object
   that stands in the corridor, the fog or headlight range, and optionally a surface that the depth network places above
   the ground. An additional cue can only shorten the distance.
6. **Objects.** Detections are followed from frame to frame by overlap and motion. A track ends after 1.5 s without a
   match. Tracks serve to count and to avoid repeated warnings. They are not used to predict movement.
7. **Events.** A condition is confirmed after two frames within a second, or one when it is critical. It ends after two
   seconds without support, and does not return for ten seconds unless it became more severe.

## Capabilities

| Capability | Needs | Method | Confidence | Fails when | Evaluated |
|---|---|---|---|---|---|
| Road area | Picture | YOLOP | Mean road score | Unpaved or unusual roads, mountain clip | KITTI road labels |
| Lane lines | Painted lines | YOLOP | Number of line points | No paint, snow, glare | Only through the bend |
| Road edge | Road area | Outline of the road area | From road area | As road area | Not alone |
| Bend | Lens height, angle of view | Curve fitted on flat ground | Margin of its own | Sharp bends, junctions | KITTI inertial unit |
| Clear distance | Lens height, horizon | Flat ground | Margin | Crests, dips, wrong height | KITTI laser |
| Objects | Picture | YOLOX | Score from 0.35 | Small, hidden or unknown kinds | KITTI object labels |
| Fog range | Daylight, flat road | Brightness profile | Found or not | Traffic ahead, strong shadow | Synthetic fog |
| Darkness | Picture | Brightness rule | None | Street lamps. The user can declare night | Drawn pictures |

**Not offered, shown as unknown or never claimed:** road signs, surface type, wetness, friction, gradient, vehicle speed,
time to collision.
