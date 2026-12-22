# Known issues and next tasks

- [x] Use player profiles and optional timed foot overrides in the three staged actions.
- [ ] Add a touch editor and validate authored contacts after retiming. In the example, H4 is said to win the ball at 0.8 s but stands more than 2 m from it.
- [ ] Check direction changes and side steps on noisy tracks. Tell a first touch, a dribble and a tackle apart.
- [ ] Extend the scripted penalty dive to automatic shot reactions. The keeper's reaction currently uses the last goal recorded against his team.
- [ ] Refine facial likeness and hair; the shirt and shorts can still intersect in extreme poses.
- [ ] Measure frame times at each quality level on real graphics cards, then tune the automatic choice in `quality.js`.
- [ ] Check the Dembélé–Barcola sequence and the build-up before Porro against the source before quoting distances or pass counts.
- [x] Replace the hand-posed strike with a real kick recording (CMU trial 11_01).
- [ ] Add a second captured strike (trials 10_01 to 10_06) so that two shots do not look identical, and a captured short pass.
- [ ] Test several replays and check what the field camera hides.
- [x] Preserve recorded ball samples, player positions and camera calibration on JSON round trips.
- [x] Track camera motion locally, highlight missing intervals and store tracked views in the project.
- [ ] Measure drift on real broadcast footage with fast pans, zooms, close-ups and hard cuts. Check accuracy against manually placed pitch landmarks.
- [ ] Porro video: place the 20 s before the switch of play in the editor, then add shots 5 to 8 to `render/videos/porro.json`.
- [ ] Blender render: moving LED boards, and motion blur of the camera itself in fast pans.
