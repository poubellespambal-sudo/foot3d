# Known issues and next tasks

- [ ] Let the JSON say who touches the ball and with which foot. In the example, H4 is said to win the ball at 0.8 s but stands more than 2 m from it.
- [ ] Check direction changes and side steps on noisy tracks. Tell a first touch, a dribble and a tackle apart.
- [ ] Animate the full goalkeeper dive and the net moving. The keeper's reaction currently uses the last goal recorded against his team.
- [ ] Better faces, hair and body variety. The crowd is a static procedural texture.
- [ ] Measure frame times on PC and mobile, then tune grass density and shadow resolution.
- [ ] Test several replays and check what the field camera hides.
- [x] Preserve recorded ball samples, player positions and camera calibration on JSON round trips.
- [x] Track camera motion locally, highlight missing intervals and store tracked views in the project.
- [ ] Measure drift on real broadcast footage with fast pans, zooms, close-ups and hard cuts. Check accuracy against manually placed pitch landmarks.
