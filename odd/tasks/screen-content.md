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

- [x] U0 — Branch hygiene and readiness items 1–3 · route: inline (mechanical, 4 small files)
  - Commit pending visual polish; ignore `screenshots/` and `_material/`.
  - Demo page returns 404 in production; `/turns/queue-v2` added to AuthContext public routes.
  - Rebase onto `origin/fix/investigacion-reportes-20260505`.
  - Checks: `npm test`, `npm run build`.
- [x] U0b — Review correction: stop the ElevenLabs voice when a call ends early (readiness item 4) · route: inline (designed from two files already read; surgical)
- [x] U0c — Readiness follow-ups from the review advisories (see "Review advisories") · route: delegated UI writer, with U4
- [x] U1 — Shared layer, lands alone · route: delegated writer (schema, migration, contracts, auth helpers, middleware matcher)
  - Checks: `npx prisma validate`, migration SQL applied twice on local DB, jest, build.
  - Verify two unproven premises: middleware buffers non-GET bodies in Next 15.0.3; deploy scripts re-clone the app dir.
- [x] U2a — Backend read path (Codex worktree): range, magic bytes, MP4 probe, storage, playlist and media routes
  - Checks: jest; `curl` Range → 206; ETag → 304.
- [x] U2b — Backend write path (Codex worktree): upload, replace, CRUD, order, config
  - Checks: jest; sample video upload; stable memory on a 100 MB upload; audit rows.
- [x] U3 — Playback logic (Kimi worktree, parallel with U2): `playbackMachine.js`, `planIngest.js`, tests
  - Checks: jest.
- [x] U4 — Announcer wiring + readiness items 4–5 · route: delegated UI writer (serial)
  - Checks: jest; Playwright script proving pause happens before the bell.
- [x] U5 — ContentStage, playlist hook, CallingStage integration · route: delegated UI writer (serial)
  - Checks: visual loop; ordering script; long run with simulated calls.
- [x] U6 — Admin page, route lists, dashboard link · route: delegated UI writer (serial)
  - Checks: visual loop; full CRUD locally.
- [x] U7 — Version, release notes, deploy runbook · route: inline
  - Checks: PR open; local rollback drill.

## Open items for the owner

- ElevenLabs voice in queue-v2 sends the patient name to a third party. Decide before launch.
- Confirm delivery strategy (feature-branch-chain vs single PR).
- SSH key for the INER server no longer authenticates from this machine.

## Review advisories (non-blocking, from lineage review-1e4fe1744e13ce54)

To handle before launch (U0c / U4) unless the owner decides otherwise:
- R3-stale-poll-reannounce / R4-out-of-order-poll-reannounce: an in-flight or out-of-order poll can re-announce a patient that was just finished.
- R4-watchdog-leaves-queue-duplicate: the 50 s watchdog clears the current call but leaves the queue; `updateCall` has no timeout.
- R4-reload-on-outage-strands-kiosk: reloading during an outage leaves the TV on the browser error page.
- R2-default-cubicle-uno: voice says "cubículo uno" when the cubicle name is missing while the screen shows "-".
- R3-tts-length-backoff: a long patient name gets a 400 and triggers the 60 s ElevenLabs backoff for everyone.
- R1-tts-unauth-cost-abuse: `/api/tts/announce` spends the ElevenLabs key on any caller-supplied text, unauthenticated.
- R1-tts-patient-name-third-party: owner decision (see open items).
- R3-framer-major-bump: framer-motion 6 → 11 app-wide. No removed v6 API is used in the repo (searched), build passes; other screens still need a visual smoke test.
Lower priority: asset version drift, duplicated audio unlock/reset, stale docs, unused gltf devDependencies, announcer without tests.

## Progress and evidence

- 2026-12-10 U0: commits `polish(queue-v2): design tokens…` and `chore(queue-v2): QA demo page hidden in production…` (d2bcad3 after rebase).
  Rebased onto `origin/fix/investigacion-reportes-20260505` with no conflicts.
  `npm run build:prod`: success, `/turns/queue-v2` built. `npm test`: 201/206; the 5 failures are
  `__tests__/labsisTubeMapping.test.js`, whose sources are identical to the production branch (not re-run there).
- 2026-12-10 U0b: commit 7422216 `fix(queue-v2): stop the ElevenLabs voice when a call ends early`.
  RED observed (2/2 failing) then GREEN: `npm test -- __tests__/ttsEngineCancel.test.js __tests__/finishGate.test.js` → 10 passed. ESLint clean.
- Review: tier high, consent granted by the owner, four lenses, one correction (R3-cleanup-el-audio),
  targeted validation → approved, acknowledged (authority burned). Reviewed boundary: 7422216.
- U3 launched on worktree `../toma-turno-playback` (branch `feat/screen-content-playback`), Kimi k3.1-pro; ahead of U1 because it is pure logic with no schema dependency.

## Next step

U1 on branch `feature/screen-content` (stacked on `feature/queue-v2-redesign`); review U3 when Kimi reports.

## Progress update (2026-12-10, second pass)

Reviewed boundary: `d723c89` (every commit up to it is covered by an acknowledged native review).

| Unit | Who | Commits | Native review | Checks observed by the orchestrator |
|---|---|---|---|---|
| U1 | Opus writer | `b282819`, `487731d` | high, 4 lenses, approved (`review-4ffb796d9a3d9c2c`) | 115 new tests pass; matcher present in the build manifest |
| U3 | Kimi (1 correction round) | `3945719`, `d942d2b`, `d489949`, `e9e8ca9`, merge `aead808` | medium, approved | 34 tests pass; diff read; first delivery rejected (H1 kill switch lost, H2 playlist during grace/call) |
| U4 + U0c | Opus writer | `6320ddd`, `cd41c9f`, `e5beda7` | medium, approved (`review-067d0ffca6e64483`) | 53 targeted tests pass |
| U2a + U2b | Codex (commits made by the orchestrator: sandbox could not write the git index) | `7ac4db6`, `99522bd`, `d328ab1`, `773679b`, merge `d723c89` | medium, approved (`review-c548b1191f5c258d`) | 156 screen-content tests pass; eslint clean; MP4 probe on the real sample video: avc1/mp4a, 61,803 ms, fast-start |

Full suite at `d723c89`: 496 pass, 5 fail (`labsisTubeMapping`, pre-existing).

Not yet observed: live upload of the sample video against a running server, memory while uploading 100 MB, `curl` Range → 206 over HTTP (handler-level tests only), pause-before-bell measured in a browser.

### Contract for U5 (from U4)
- `useCallAnnouncer({ onCallStart, onCallEnd })`, wired in `pages/turns/queue-v2.js`.
- `onCallStart(call)` fires synchronously before `setCurrentCall` and again as the first statement of the bell sequence; 1–3 times per call; must be idempotent for the consumer. Chained calls fire `onCallStart(B)` with no `onCallEnd` in between.
- `onCallEnd({ reason })` fires once when the announcer goes idle with an empty queue.
- The playlist endpoint returns `{ config: { enabled, graceSeconds, ... }, items }`; `normalizePlaylist` expects the flat `{ enabled, graceMs, items }`: the playlist hook adapts it.

### Advisories carried forward (non-blocking)
- U1: audit IP is spoofable through `x-forwarded-for`; upload routes have no rate limit (auth only); extension list duplicated in `STORED_FILE_NAME_PATTERN`.
- U4: a failed `updateCall` PUT is suppressed for 20 s (`useCallAnnouncer.js:129-138`); hook wiring has no test; long cubicle name truncation.
- U2: file is published before the DB transaction commits, so a failed commit can leave an unreferenced file (`adminRepo.js:74-75`); `sweepIncoming` is never called; upload lock is process-local (fine with one PM2 process).
- Not implemented, need an owner decision: kiosk reload during an outage; `/api/tts/announce` is unauthenticated; patient name sent to ElevenLabs.
- Security, outside this feature: `deploy_production.sh:16` holds an SSH password in plain text in a public repository. Rotate it.

### Owner decisions pending
- Spoken text when the cubicle is missing ("Atención, paciente X... Repito... paciente X.").
- A call that started without audio is announced once, late, if audio gets enabled mid-call. Keep?

## Progress update (2026-12-10, third pass)

Reviewed boundary: `9429804`. Tasks U5, U6 done; U7 in this commit.

| Unit | Who | Commits | Native review | Checks observed by the orchestrator |
|---|---|---|---|---|
| U5 | Opus writer | `be17623`, `0b5dbe1`, `b15e024` | medium, approved (`review-1d695c6a56793c8d`) | Isolated Chromium, real sample video, 2 calls × 2 resolutions: `interrupt`/`video-paused` ~10 ms before `bell-start` in all 4 calls; content video unmounted during the call; restart from 0 with sound after grace; no console errors; media route 206 over HTTP; screenshots reviewed at 1920×1080 and 1280×720 |
| U6 | Opus writer | `51c4873`, `9429804` | medium, approved (`review-4157a0515cfc7a36`) | Mocked session + API at 1280/768/360: no horizontal overflow; reorder 409 shows the reload notice; a Flebotomista is sent back to `/`; `npm run build:prod` compiles |

End-to-end against `next start` + throwaway local Postgres (deleted afterwards): upload without token 401; real video accepted (61,803 ms, inactive, content-addressed); duplicate 409; PNG declared as MP4 415; image accepted; activate, reorder, playlist in the new order, `If-None-Match` 304; 117 MB / 25 min video rejected `TOO_LONG` after being streamed (RSS 235 → 292 MB, short sampling window); config merge; audit rows written (CREATE 2, UPDATE 3, REORDER 1); `.incoming/` empty at the end.

Not done: test on a real INER TV; long soak run; `prisma migrate deploy` against a copy of production.

### Advisories carried forward (U5, U6)
- Hook wiring (`usePlayback.js:66-91`) has no unit test (covered by the browser proof only); stage layer height (`CallingStage.jsx:52-59`); playlist status reporting (`useScreenPlaylist.js:48-51`).
- `pages/admin/screen-content.js:264-276` and `components/ProtectedRoute.js:37` (informational warnings).

### Owner decisions pending (added)
- Tips or empty stage during the grace wait (today: tips).
- Retry with sound when the browser blocks audible autoplay (today: stays muted for the session).
- Supervisors now see the "Administración" row on the dashboard with only the "Pantalla de espera" button.
- Warn when an uploaded video has no audio track?
- The poster PDF renders as ONE wide image with both posters; the client asked for two images: needs cropping.
