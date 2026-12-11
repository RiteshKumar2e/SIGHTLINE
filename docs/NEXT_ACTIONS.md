# Next actions

1. **Connect Turso.** `npm install` in `backend` and `frontend`, create the database, fill `backend/.env`, start, then
   run one sample analysis and read it again after a restart.
2. **Try a real phone** with `npm run start:phone`: certificate, camera, satellite speed, screen staying on, heat.
3. **Measure on an Indian road.** Standing vehicle, laser rangefinder, 10 positions are enough for a first impression.
4. **Find out why the mountain clip shows no road.** Likely a gap in the training data of YOLOP. Try another road
   network before changing thresholds.
5. Add the measured delay to the reaction time.
6. Replace own icons by Lucide, if still wanted: `npm --prefix frontend install lucide-react`, then exchange the drawings
   in the icon component.
7. Check the accident figures in the ministry report and the date and rules of the 2027 competition.
8. Register the contact domain, or change the address in `Footer`, `About`, `Privacy` and `Terms`.
9. Update vitest to version 5 to remove warnings about test tools.
