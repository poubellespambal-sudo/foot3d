# Known issues and next tasks

- [x] Use player profiles and optional timed foot overrides in the three staged actions.
- [ ] Add a touch editor and validate authored contacts after retiming. In the example, H4 is said to win the ball at 0.8 s but stands more than 2 m from it.
- [ ] Check direction changes and side steps on noisy tracks. Tell a first touch, a dribble and a tackle apart.
- [ ] Extend the scripted penalty dive to automatic shot reactions and animate the net. The keeper's reaction currently uses the last goal recorded against his team.
- [ ] Refine facial likeness, curl geometry and cloth intersections in extreme poses. The crowd is a static procedural texture.
- [ ] Check the 10 m detail transition on moving close-ups and measure frame times with 22 players on hardware.
- [ ] Check the Dembélé–Barcola sequence and the build-up before Porro against the source before quoting distances or pass counts.
- [ ] Measure frame times on PC and mobile, then tune grass density and shadow resolution.
- [ ] Test several replays and check what the field camera hides.
- [x] Preserve recorded ball samples, player positions and camera calibration on JSON round trips.
- [x] Track camera motion locally, highlight missing intervals and store tracked views in the project.
- [ ] Measure drift on real broadcast footage with fast pans, zooms, close-ups and hard cuts. Check accuracy against manually placed pitch landmarks.
