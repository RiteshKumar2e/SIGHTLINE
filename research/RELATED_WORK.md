# Related work, compared

"Not stated" means that we did not find it. Works marked * were read as abstracts only, so their entries are brief.

| Work | Approach | Data | Limits for our purpose | Difference in SIGHTLINE |
|---|---|---|---|---|
| Hautière 2006 | Fog visibility from the brightness profile of one camera | Own recordings in fog | Daylight fog only, no speed | Used as one of several limits, then turned into a speed |
| Gallen 2010, 2013 | Advised speed from weather, visibility and friction, based on risk | French road and weather data | Needs inputs beyond a camera, no bound on the distance error | One camera, declared friction, measured distance error |
| Gallen 2015 | Visibility in fog at night | Own recordings | No speed | At night only an assumed headlight range |
| Stein 2003 | Range from one camera on flat ground | Own recordings | Range to vehicles, no speed advice | Same geometry. The error becomes a margin |
| Orzechowski 2018 | Assumes hidden road users behind each limit of view | Simulation and maps | Planner of an automated vehicle | Advice to a person, no prediction |
| Taş 2023 * | Planner with a limit on the chance of not stopping in view | Not checked | Automated vehicle | As above |
| Li 2024 * | Cruise control with conformal bounds on perception error | Not checked | Distance to the vehicle ahead | Bound on visible road instead |
| Su 2024 * | Conformal bounds for camera occupancy maps | Not checked | No speed | Simple geometry that runs on a laptop |
| US 10,668,924 | Speed from stopping distance as a share of visibility | Patent | No stated bound on error | Closest to the idea as a whole |
| US 11,204,608 | Camera visibility on bends, highest speed with a possible stop | Patent | No stated bound on error | Close for bends |

## Products

| Kind | Speed comes from | Gap |
|---|---|---|
| Intelligent speed assistance, required in new cars in the EU (Regulation 2021/1958) | Posted limits, from signs and maps | Does not know whether the road is visible |
| Adaptive cruise control, emergency braking | Vehicles and people ahead | Reacts to objects, not to missing sight |
| Navigation apps | Map limits | Limits are often missing on rural roads |

SIGHTLINE competes with none of them. It measures sight.
