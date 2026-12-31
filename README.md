# Fit my day

A to-do app that drops your tasks into the gaps in your day. Plain HTML, CSS and JavaScript, no build step, installable and usable offline.

- **+** adds a task: type a name and minutes, such as `Gym 45`.
- **Fit my day**: pull it down and the tasks fall into the free gaps between today's events.
- Drag the handle on a block when it runs over; tasks that no longer fit move to a later slot.
- Tap a gap to add an event; tap a task or event to edit it, delete it or move it to another day, before or after planning.
- Tap **Today** to plan another day. Tasks left over from past days move to today.

Everything you enter stays in your browser's storage.

Run locally with `python3 -m http.server` and open `http://localhost:8000`.

Uses [Matter.js](https://brm.io/matter-js/) (MIT) and [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) (SIL OFL 1.1). Interaction design after a concept by [Serhan Baydı](https://x.com/serhanbaydi/status/2137212144038932644).
