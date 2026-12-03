# Regen4 Space — Remaining Work

Snapshot of the work still needed to fully satisfy `PRD.md` (v1.0.0).
The code-level gaps from the previous pass are implemented; what remains
is verification on real Android/Termux hardware and a few product-level
limitations that cannot be finished from this environment.

Legend: **[H]** high priority (PRD/acceptance criteria), **[M]** medium, **[L]** low/polish.

---

## How to verify

```bash
node --check server.js
node core/startup.js --help
npm start          # interactive access-mode menu
```

Static checks already run:

- `node --check` on every `core/*.js` module and `server.js`.
- `node --input-type=module --check` on every `public/js/**/*.js` module.
- Module load smoke test for `core/tunnel`, `core/services`, `core/apps`.
- HTTP smoke test on a temporary port: `/api/health`, `/api/auth/status`,
  `/api/services`, `/api/services/ssh`, `/api/apps`, `/api/network`.
- `PUT /api/services/nginx/config` → environment override persisted,
  returned by the detail view, and cleared again.

---

## Still requires a real device

These cannot be confirmed on Windows and must be checked in Termux on Android.

- [ ] [H] Install from scratch using the documented flow (`git clone` → `bash install.sh` → `Regen4`).
- [ ] [H] Confirm `install.sh` registers `Regen4` in `$PREFIX/bin` and that it starts after a fresh Termux session.
- [ ] [H] Run `termux-setup-storage`; confirm `/storage/emulated/0` appears in the File Manager and uploads/downloads work inside Android scoped storage.
- [ ] [H] Verify `cloudflared` installation offer and both tunnel modes (token and `~/.cloudflared/config.yml`) against a real Cloudflare account.
- [ ] [H] Test local mode from a second device and from Cloudflare Tunnel; confirm the dashboard binds correctly and only configured ingress hostnames are exposed.
- [ ] [H] Confirm the App Center install/update flows for `pkg`, `npm` and `git` sources on aarch64 Termux.
- [ ] [H] Verify monitoring on real hardware: CPU, RAM, storage, `/sys/class/thermal` temperature and battery via `termux-api`/sysfs. Unavailable metrics must stay `—`.
- [ ] [M] Verify SSH start/stop (`sshd`, port 8022) and Nginx start/stop (port 8080) behaviour, including the "already running outside Regen4" path.
- [ ] [M] Verify service environment overrides actually reach spawned processes and survive a restart.
- [ ] [M] Verify session invalidation after a password change signs out other browsers.
- [ ] [M] Check Android battery optimisation / Termux wake-lock behaviour and document realistic 24/7 expectations in `README.md`.
- [ ] [M] Verify the UI at phone widths in both English and Indonesian (nav drawer, modals, tables, file manager, terminal).
- [ ] [M] Confirm keyboard/accessibility behaviour of the terminal and modals with TalkBack or a hardware keyboard.

---

## Known product limitations (documented, not code bugs)

- [ ] [M] **Tunnel per-service reachability** — Regen4 cannot know Cloudflare ingress rules from `cloudflared`. The Network page shows every running service as reachable locally/LAN and marks the tunnel column "Cloudflare ingress required". If per-service tunnel status is required later, add an explicit `remoteExpose` flag per service and a configured hostname mapping.
- [ ] [M] **True byte-percentage App Center progress** — progress is stage-based (10/25/45/80/90/100) because `pkg`, `npm` and `git` do not emit a stable percentage on Termux. A real percentage would require parsing per-tool progress output.
- [ ] [M] **Service configuration is environment + read-only process info** — command, args, port and mode come from the catalogue. Editable environment overrides are persisted in `data/state/services.json`; changing the command/port requires editing `core/catalog.js`.
- [ ] [M] **Git update tag validation** — updates verify a valid `owner/repo` remote, a matching `origin`, safe directory names and release-tag format. Applying a specific upstream tag is left to the upstream default branch (`git pull --ff-only`); full tag pinning is future work.
- [ ] [L] **No automated test suite** — only syntax, module-load and HTTP smoke checks are run. Android-specific behaviour has no CI coverage.
- [ ] [L] About page licence/credits are placeholders until the project declares a licence.

---

## Completed in this pass (for reference)

- `README.md`: install, startup, Termux/storage permissions, security notes, Cloudflare token + config-file setup, troubleshooting.
- `install.sh`: offers `cloudflared` install (pkg, then official release binary), explicit `termux-setup-storage` guidance, keeps existing config/state and says so.
- App Center: stage-based progress percentage, 2000-line job log with revision counter, release-tag validation, user-data preservation message.
- Services: per-service environment override controls persisted in state, effective environment in detail view, stale-PID no longer reported as running.
- Tunnel: `useConfig` support (`~/.cloudflared/config.yml`) and matching Settings control.
- App Center and Services: catalogue summary/description/notice/category/note localized for English and Indonesian.
- Localization: stored locale applied to login/reload and `document.lang`; time-unit strings verified; error fallbacks now localized.
- Logs: "Clear view" stays hidden across source/level filter changes.
- Network: pending mode no longer labelled as current; duplicate backend English tunnel errors removed.
- Settings: password/username errors use localized messages; invalid port message localized; logout available in Account tab.
- CSS: `#topbar-status` mobile selector fixed; 9px labels raised to 10px; table headers raised to 10px.
- File Manager: per-item inaccessible-path errors surfaced; storage-root labels localized.
