# Literature review

Search of December 2026 in publisher sites, arXiv and patents. It is not systematic. Some arXiv papers were read as
abstracts only, marked in [REFERENCES.bib](REFERENCES.bib).

**Speed from sight distance.** Road design has long tied speed to stopping sight distance (IRC 66, IRC 73). Gallen and
others (2010, 2013) bring this into the vehicle: they advise a speed from weather, visibility and friction.

**Seeing the distance.** Hautière and others (2006) measure visibility in daytime fog with one onboard camera. Gallen and
others (2015) treat fog at night. Stein and others (2003) show for a single camera that the error in range grows with
the square of the distance, because the angle error is what stays constant. Our choice of inverse distance follows from this.

**Depth and ground.** Depth Anything V2 (Yang and others, 2024) predicts relative depth without a scale, so it cannot give
metres by itself. GVDepth (Koledić and others, 2024) uses the ground and the camera height to add scale, as we do with
plain geometry.

**Road, lanes and weather.** YOLOP (Wu and others, 2021) finds road, lanes and vehicles in one network and is small enough
for a processor. Sakaridis and others (2018) show that road networks lose accuracy in fog and train with synthetic fog.

**Wet roads and friction.** Pictures can suggest that a road is wet. We found no basis for reading a friction value from
an ordinary picture, so SIGHTLINE asks the user to choose a scenario.

**Sight distance from the vehicle.** Bassani and others (2015), Agina and others (2021) and others measure sight distance with
laser scans. This is more accurate and needs costly equipment. It is a good reference for a pilot.

**Uncertainty.** Conformal prediction (Vovk and others, Lei and others, Angelopoulos and Bates) gives a bound for any
predictor, provided new data is exchangeable with the calibration data. Frames from different roads are not. Li and
others (2024) combine it with adaptive cruise control, Su and others (2024) with camera occupancy maps.

**Planning with limited sight.** Orzechowski and others (2018) assume a hidden road user behind each boundary of view.
Taş and others (2023) constrain the probability of not stopping inside the visible distance. Responsibility-sensitive
safety (Shalev-Shwartz and others, 2017) formalises similar rules.

**Speed assistance.** Carsten and Tate (2005) estimate large savings in accidents when limits are assisted. The EU
requires such systems in new cars. They rely on posted limits, not on what is visible.

**Indian roads.** IDD (Varma and others, 2019) shows how strongly Indian traffic differs from western data. We found no
public Indian recording with reference sight distance.
