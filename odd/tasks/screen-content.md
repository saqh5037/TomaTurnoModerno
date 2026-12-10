# Feature: screen-content (educational content on the waiting-room screen)

Locator: `odd/tasks/screen-content.md` · Engram mirror: `odd/screen-content/tasks`
Created: 2026-12-10 · Branch: `feature/queue-v2-redesign` (queue-v2 slice), then `feature/screen-content` stacked on it.

## Objective

Show educational videos and images on the queue-v2 waiting-room screen during idle time, and give
INER staff an admin module to upload, order, enable/disable and replace content.

## Problem and why

INER asked for patient education content on the turn screen ("cortinas") without depending on
developers. Source briefing lives outside this repo (support folder, meeting of 2026-12-10).

## Non-negotiable constraint

Content only plays in idle time. A patient call interrupts it at that instant. The call must not
degrade: no added delay, no overlapping audio, nothing covering it.

## Product decisions (owner, 2026-12-10)

- v1 targets queue-v2. queue-v2 has never been deployed, so launch includes its readiness review.
  `/turns/queue` stays untouched and is the rollback.
- Videos play with audio and are cut the instant a call starts.
- After the call the interrupted video restarts from zero.
- Admin controls order and seconds per image. No weighting, no gaps between loops.
- Roles: admin and supervisor.
- Items only have an active on/off switch.
- Content returns after a grace period following the last call (default 10 s, adjustable).
- All screens; media uploaded to the server; MP4 H.264/AAC, JPG/PNG/WebP.

## Scope

In: data model, upload and media serving, playlist endpoint, playback state machine, queue-v2
integration, admin page, queue-v2 readiness fixes, deploy runbook.
Out: production DB, deploy to INER, producing the branded video, legacy `/turns/queue`.

## Baseline facts

- Live production: v2.8.65 (read from the production login page on 2026-12-10), i.e. branch
  `origin/fix/investigacion-reportes-20260505` at `7e3b1eb`. PRs #3 and #4 (both v2.8.66) are open and not deployed.
- SSH read access to the server failed on 2026-12-10 (`Permission denied (publickey,password)`).
- TDD mode: no project configuration found; ordinary functional checks apply. Runner: `npm test` (Jest), `npm run build`.
- Review mode: receipt-driven development is on (global).
- Delivery strategy: feature-branch-chain (orchestrator default, to be confirmed by the owner):
  slice 1 = queue-v2 readiness on `feature/queue-v2-redesign`; later slices stack on it.

## Tasks

- [ ] U0 — Branch hygiene and readiness items 1–3 · route: inline (mechanical, 4 small files)
  - Commit pending visual polish; ignore `screenshots/` and `_material/`.
  - Demo page returns 404 in production; `/turns/queue-v2` added to AuthContext public routes.
  - Rebase onto `origin/fix/investigacion-reportes-20260505`.
  - Checks: `npm test`, `npm run build`.
- [ ] U1 — Shared layer, lands alone · route: delegated writer (schema, migration, contracts, auth helpers, middleware matcher)
  - Checks: `npx prisma validate`, migration SQL applied twice on local DB, jest, build.
  - Verify two unproven premises: middleware buffers non-GET bodies in Next 15.0.3; deploy scripts re-clone the app dir.
- [ ] U2a — Backend read path (Codex worktree): range, magic bytes, MP4 probe, storage, playlist and media routes
  - Checks: jest; `curl` Range → 206; ETag → 304.
- [ ] U2b — Backend write path (Codex worktree): upload, replace, CRUD, order, config
  - Checks: jest; sample video upload; stable memory on a 100 MB upload; audit rows.
- [ ] U3 — Playback logic (Kimi worktree, parallel with U2): `playbackMachine.js`, `planIngest.js`, tests
  - Checks: jest.
- [ ] U4 — Announcer wiring + readiness items 4–5 · route: delegated UI writer (serial)
  - Checks: jest; Playwright script proving pause happens before the bell.
- [ ] U5 — ContentStage, playlist hook, CallingStage integration · route: delegated UI writer (serial)
  - Checks: visual loop; ordering script; long run with simulated calls.
- [ ] U6 — Admin page, route lists, dashboard link · route: delegated UI writer (serial)
  - Checks: visual loop; full CRUD locally.
- [ ] U7 — Version, release notes, deploy runbook · route: inline
  - Checks: PR open; local rollback drill.

## Open items for the owner

- ElevenLabs voice in queue-v2 sends the patient name to a third party. Decide before launch.
- Confirm delivery strategy (feature-branch-chain vs single PR).
- SSH key for the INER server no longer authenticates from this machine.

## Progress and evidence

(none yet)

## Next step

U0.
