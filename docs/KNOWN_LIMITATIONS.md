# Known limitations

Ordered by how much they matter for safety.

1. **The safety margin does not hold its target.** 71.9 % of unseen frames instead of 90 %, and no frame at all in the
   worst recording. See [EXPERIMENTS.md](EXPERIMENTS.md).
2. **Not validated in India.** There is no reference distance for any Indian road, and KITTI has no category for rural
   roads. Two Indian samples were only looked at:
   - Mountain road in Uttarakhand: no usable road in 16 of 16 frames, so no advice at all.
   - Fog at night: advice in all 16 frames, always marked as low confidence.
3. **It misses obstacles, and people most of all.** 8 of 19 obstacles within 40 m were recognised. In a separate test the
   full detector found 8 of 27 people and 16 of 42 cyclists, the fast one 6 and 13. The detector knows only everyday object
   classes. Potholes, speed breakers, debris, carts and autorickshaws are not among them.
4. **Sharp bends look too gentle.** Below 300 m radius the estimate was at 31 % of the true curvature (median).
5. **Flat ground is assumed.** Crests, dips and changing gradients produce wrong distances without a warning.
6. **Friction is not seen.** Water, gravel, mud and worn tyres change the stopping distance. The user chooses a
   scenario.
7. **Advice is often too low to be useful.** Credited distance ends at 49 m, so a clear straight road gives at most
   39 km/h. Of the safe speeds, 59 % were flagged.
8. **It depends on correct mounting.** A wrong lens height shifts every distance in proportion. Nothing checks it.
9. **Fast networks are not measured against reference distances.** Live monitoring uses them on slow machines and
   marks the result as low confidence.
10. **Slow compared with a vehicle.** About 2 to 4 frames per second and up to 2 s from capture to result on the
    development laptop. At 60 km/h a vehicle covers 33 m in two seconds. This delay is not part of the reaction time.
11. **Not predictive.** It does not expect a person to step onto the road, or a vehicle to brake.

12. **Bad weather can raise the advice.** In synthetic fog, night and rain this happened in 14 to 29 % of accepted frames.

## Not tested

Real phones, Firefox, Safari, a moving vehicle, heat, vibration.

## Data

Networks are used as published, without training on Indian roads. Their training data has its own gaps.
