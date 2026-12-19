\# Dev log



\## 2026-12-19 — Phase 0

\- Created the GitHub repo and the README with the roadmap.

\- Pushed the first 3D replay engine prototype (engine/) and an example action (data/).

\- Next: Python virtual environment, then Phase 1.


## 2026-12-19 — Phase 1: a better-looking engine

- Night stadium: tone mapping (ACES), soft shadows from one key light, striped and textured grass, stands with a crowd, LED boards, floodlights, sky.
- Players are now small athletes with hips, knees, shoulders and elbows. The running animation is driven by the distance run, so the legs match the speed. They face where they run, or the ball when standing.
- The ball has a real ball texture, rolls on the grass, and leaves a glowing trail when it flies.
- New camera: follow-the-ball. New "9:16" button to preview the vertical TikTok framing.
- New annotations: highlight, zone, passing lane, caption, freeze-frame, slow motion (see the README table).
- The engine page is now built from `engine/template.html` with `python engine/build.py data/<file>.json`. A button also opens any replay.json from the computer.
- Next: export the replay as a 1080×1920 video.

## 2026-12-20 — Phase 1, animation et rendu

Les caméras proches montrent désormais les appuis, les numéros imprimés et les gestes déduits des pistes. Une première détection confondait la réception de H11 à 3,6 s avec une frappe. Mesurer aussi la séparation du ballon après le contact permet d’écarter ce cas. Le test Chromium surveille les trois départs retenus à 2,2 s, 5,8 s et 6,4 s.
