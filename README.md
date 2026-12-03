# Regen4 Space

**Android Server Platform** — turn an Android device into a small, self-hosted server you can manage from a browser, with no separate Android GUI app.

Regen4 Space runs inside [Termux](https://termux.dev). The command-line installer and the `Regen4` launcher are the only requirements on the device. After startup you manage services, apps, files, logs and networking from the web dashboard on the same device or another computer/phone on your network.

- Version: `1.0.0`
- Runtime: Node.js 18+ inside Termux
- Access modes: Local network or Cloudflare Tunnel
- Languages: English and Bahasa Indonesia

> Android is not a server OS. Regen4 Space works well for personal projects, development, home automation and learning, but Android may stop background processes to save power. Do not assume guaranteed 24/7 uptime for critical workloads.

---

## Requirements

- An Android device with [Termux](https://f-droid.org/packages/com.termux/) installed (the F-Droid build is recommended; the Play Store build is outdated).
- Node.js 18 or newer, `npm`, `git` and `curl` inside Termux. `install.sh` can install Node.js and git through `pkg` when they are missing.
- Network access on the same device for installation, and optionally from other devices for remote access.
- Shared-storage permission if you want the File Manager to browse `/storage/emulated/0`.

Termux packages are installed with:

```bash
pkg update && pkg upgrade
pkg install nodejs-lts git curl
```

## Installation

```bash
git clone <REPOSITORY_URL>
cd Regen4Space
bash install.sh
```

`<REPOSITORY_URL>` must be replaced with this project's actual repository URL. Replace it before copying the command.

The installer:

1. Checks that it is running in Termux (use `bash install.sh --force` only for development on another POSIX system).
2. Installs missing `nodejs-lts`, `git` and `curl` packages through `pkg` when possible.
3. Creates the runtime directories under `data/`.
4. Creates `config/settings.json` only when it does not exist. **An existing configuration is never overwritten.**
5. Installs npm dependencies.
6. Registers the `Regen4` command in `$PREFIX/bin`.
7. Offers to run `termux-setup-storage` when shared storage is not mounted.
8. Offers to install `cloudflared` for Cloudflare Tunnel access.

Existing files under `config/settings.json`, `data/state/` and `data/logs/` are preserved. To upgrade source code later, `git pull` in this directory and run `bash install.sh` again; user configuration and service/app state stay in place.

## Start

```bash
Regen4
```

The first run opens the access-mode menu:

```text
       REGEN4 SPACE
  Android Server Platform

  Select access mode:

  [1] Local Network
  [2] Cloudflare Tunnel

  [0] Exit

  Select:
```

You can also start directly:

```bash
Regen4 --mode local
Regen4 --mode tunnel
Regen4 --mode local --port 8787
Regen4 --help
```

Then open the printed dashboard address in a browser:

- On the phone: `http://127.0.0.1:8787`
- On the local network: `http://<phone-lan-ip>:8787`

The first visit asks you to create the administrator account. Passwords are stored with `scrypt` and a random salt; plaintext passwords are never written to disk or logs.

### Access modes

**Local Network** binds the dashboard to `0.0.0.0` (or the configured bind address) and prints the LAN addresses. Other devices on the same network can connect. Android firewall/VPN apps and router client isolation can block this; if so, check those first.

**Cloudflare Tunnel** binds the dashboard to `127.0.0.1` and starts `cloudflared` when it is configured and auto-start is enabled. Regen4 does **not** automatically publish every local service. Only hostnames you add to your Cloudflare Tunnel ingress rules are reachable from the internet.

## Cloudflare Tunnel setup

Cloudflare Tunnel remote access is opt-in. Regen4 supports two configurations:

### Option A — Token (recommended)

1. Install `cloudflared` (`bash install.sh` offers this, or see below).
2. In the Cloudflare Zero Trust dashboard, create a tunnel and add a **Public Hostname** that points to your dashboard, for example:
   - Hostname: `regen.example.com`
   - Service: `http://127.0.0.1:8787`
3. Copy the tunnel token.
4. In Regen4 → **Settings → Security**, paste the token and save the public hostname.
5. Start the tunnel from **Network**, or run `Regen4 --mode tunnel` with *Auto-start tunnel* enabled.

Manual `cloudflared` installation in Termux:

```bash
pkg install cloudflared
# or download the official binary for your architecture
curl -fL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64 \
  -o "$PREFIX/bin/cloudflared"
chmod +x "$PREFIX/bin/cloudflared"
```

Use `cloudflared-linux-arm`, `cloudflared-linux-amd64` or `cloudflared-linux-386` when `uname -m` reports a different architecture.

### Option B — Local config file

If you already use `~/.cloudflared/config.yml`, enable **Use ~/.cloudflared/config.yml** in Settings → Security and leave the token empty. Regen4 then runs:

```bash
cloudflared tunnel --no-autoupdate --config ~/.cloudflared/config.yml run
```

Example ingress rules:

```yaml
tunnel: regen4
credentials-file: /data/data/com.termux/files/home/.cloudflared/<tunnel-id>.json

ingress:
  - hostname: regen.example.com
    service: http://127.0.0.1:8787
  - hostname: app.example.com
    service: http://127.0.0.1:20128
  - service: http_status:404
```

Each `/api/services/<id>` entry has its own port. Only add an ingress rule for a service you intentionally want to expose. Regen4 never creates those rules for you.

Tunnel tokens and credentials are redacted from logs. Keep `~/.cloudflared/` and `config/settings.json` private (`chmod 600`).

## Configuration and data

| Path | Purpose |
| --- | --- |
| `config/settings.json` | Account hash, appearance, server bind/port, access mode, tunnel settings. Created with mode `0600`. |
| `data/logs/app.log` | Timestamped application and service logs (rotated at 5 MB). |
| `data/state/sessions.json` | Hashed browser session tokens. |
| `data/state/services.json` | Service runtime state and per-service environment overrides. |
| `data/state/apps.json` | App Center installation state. |
| `data/apps/<id>/` | Source checkouts for git-based apps such as Nextcloud. |

Absolute paths are shown in **Settings → Server** and **About**.

Server bind address and port changes take effect on the next `Regen4` start. Access-mode changes can be requested from **Network**; restart when prompted.

## App Center

App Center lists runtimes and self-hosted apps (Node.js, Python, PHP, OpenSSH, Nginx, 9Router, n8n, Nextcloud and others in the catalogue).

- A green dot means the app is detected as **actually installed** in the current environment, not merely listed.
- Install/update operations stream a log and progress into a modal. Closing the dashboard does not cancel a running operation.
- Git-based updates verify the repository and the local `origin` remote before `git pull --ff-only`. Updates keep application data outside the checkout whenever the upstream app supports it (`~/.9router`, `~/.n8n`, Nextcloud data/config).
- Nextcloud is marked **experimental**: Regen4 only fetches the source. A database, PHP and a web server are still required.

Third-party apps installed through App Center are governed by their own licenses and security practices. Review them before exposing them to a network.

## Services

The Services page manages installed runtimes and server tools. Each service card shows its installed/running/starting/error state, port, PID and local URL.

- **Start / Stop / Restart** are available where the service supports them.
- Details include logs, environment and configuration. Environment overrides can be added as `KEY=value` lines and are stored in `data/state/services.json`; restart the service to apply them.
- SSH listens on port `8022` by default in Termux. Set a password with `passwd` before logging in.
- Nginx uses the Termux configuration and typically port `8080`.
- App processes (9Router, n8n) are managed as background processes; they stop when Regen4 shuts down.

## Terminal

The built-in terminal runs commands in the Termux environment, not in a full Linux distribution. It supports multiple sessions, command history, cancellation, clear-screen and CMD- or Linux-style prompts. ANSI colours and carriage returns are preserved.

Anything you can run in Termux can be run here, including package installation. Only the authenticated administrator can use it, but commands run with the same permissions as Regen4's Termux user.

## File Manager

Browsing, copy, cut, paste, rename, download, upload, folder creation, file creation and confirmed deletion are supported.

Permitted roots are detected at runtime:

- Termux home (`$HOME`)
- Regen4 data directory (`data/`)
- Android shared storage (`/storage/emulated/0`), only after `termux-setup-storage` and Android permission

Paths are resolved and checked against those roots, so `..` and symlink tricks cannot escape them. Android scoped-storage restrictions still apply outside `$HOME` and the standard shared folders. Delete always asks for confirmation.

## Security

- The management interface requires an administrator login; API routes reject unauthenticated requests.
- Passwords use `scrypt` with a random salt and are never logged.
- The session cookie is `HttpOnly` and `SameSite=Lax`, and is marked `Secure` behind HTTPS.
- Changing the password invalidates all other sessions.
- Login attempts are rate-limited (8 failures from one IP triggers a 5-minute block).
- State-changing API requests require the `x-regen4` request header and a same-origin `Origin` check, which blocks simple cross-site form posts.
- Tunnel tokens and common secret fields are redacted from logs.
- The dashboard should be exposed only over your local network or a Cloudflare Tunnel. Do not port-forward plain HTTP to the internet; add Cloudflare Access or another authentication layer for public hostnames.
- Keep Termux and Node.js updated: `pkg upgrade`.

## Troubleshooting

**`Regen4: command not found`**
The link was not created. Run `bash install.sh` again, or add the project directory to `PATH` and run `./Regen4`.

**Port 8787 is already in use**
Start on another port: `Regen4 --port 8788`, or change it in Settings → Server and restart.

**Cannot open shared storage**
Run `termux-setup-storage`, grant the Android permission, then restart Termux. The `/storage/emulated/0` root appears in the File Manager.

**Cloudflare Tunnel says “not installed”**
Install `cloudflared` as described above, or re-run `bash install.sh` and accept the offer.

**Tunnel says “not configured”**
Add a token, tunnel name or enable `~/.cloudflared/config.yml` in Settings → Security. For a token tunnel, add a Public Hostname in the Cloudflare dashboard.

**The dashboard does not open after startup**
Check that the phone and the other device are on the same network and that no VPN/firewall isolates clients. Use the LAN address printed by `Regen4`, not `127.0.0.1`, from another device.

**A service shows “failed”**
Open its details/logs. The most common causes are a missing package, a port conflict, or missing per-app configuration (for example Nextcloud without PHP and a database).

**Logs page does not update**
Confirm the dashboard tab is visible; polling pauses in hidden tabs to save battery. Use **Refresh** to force an update.

## Project layout

```text
Regen4Space/
├── install.sh          installer
├── Regen4              launcher (Regen4 command)
├── server.js           HTTP API, auth and WebSocket server
├── core/               startup, config, auth, services, apps, files, logs...
├── config/             settings and service examples
├── data/               logs, state, cache, app checkouts
├── public/             dashboard (HTML/CSS/JS)
├── PRD.md              product requirements
└── REMAINING.md        outstanding work tracker
```

## License

License and credits are not yet declared by the project. Add them here and in the About page when finalized.
