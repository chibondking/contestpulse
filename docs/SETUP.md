# Setting up ContestPulse

ContestPulse is a live contest scoreboard: your logger's score, QSOs,
radios, rate and a world map, updating in the browser as you log. This
repo is the dashboard server. The small **ContestPulse agent**
(`contestpulse-agent`) is only needed when the scoreboard runs somewhere
other than your shack LAN. (The project was called contestscore until
December 2026; old links and settings still work.)

Pick the setup that matches where the scoreboard will run:

| You want… | Setup | Time |
|---|---|---|
| A scoreboard for the people in the shack (or on your home network) | **[A. On your LAN](#a-on-your-lan)** — no internet, no accounts, no bridge | ~10 min |
| A public scoreboard anyone can open (club members, family, social media) | **[B. Public, on a VPS](#b-public-on-a-vps)** — the server on a VPS, the bridge in the shack | ~45 min |
| Scoreboards for **several** clubs on one server | **[Multi-tenant hosting](MULTI-TENANT.md)** — for the curious; most stations don't need it | longer |

Both A and B work with **N1MM+**, **DXLog.net**, **not1mm** and **TR4W**
(anything that sends N1MM-style UDP broadcasts).

---

## A. On your LAN

Everything stays in the building. The logging PCs broadcast to the machine
running ContestPulse; anyone on the network opens the dashboard.

**You need:** any always-on machine on the shack network (a Raspberry Pi is
perfect) with **Node.js 18 or newer** and **git**.

1. **Install and start it**

   ```bash
   git clone https://github.com/chibondking/contestpulse.git
   cd contestpulse
   npm install --omit=dev
   npm start
   ```

   Open `http://<that-machine>:3000` (for a Pi, usually
   `http://raspberrypi.local:3000`). The panels stay empty until a logger
   sends something.

2. **Point your logger at it** — the three standard N1MM ports:

   | Broadcast | Port |
   |---|---|
   | Radio | 12060 |
   | Contact / Lookup | 12061 |
   | Score | 12062 |

   - **N1MM+**: Config → *Configure Ports, Mode Control, Winkey, etc.* →
     **Broadcast Data** tab. Tick Radio, Contacts and Score, and set the
     destination to your LAN's broadcast address (e.g. `192.168.1.255`)
     or the machine's IP, with the ports above. Only **one** PC in a
     multi-op should send Score.
   - **not1mm**: Settings → **N1MM** tab → *Send N1MM packets*, then set
     each port to `<contestpulse-ip>:12060` / `:12061` / `:12062`. Use the
     machine's IP — not a broadcast address (not1mm can't broadcast).
   - **DXLog.net**: turn on its N1MM-compatible UDP broadcast — see the
     README's [DXLog section](../README.md#dxlognet-configuration).

   Log a test QSO; it appears within a second.

3. **Start it at boot** (optional). Edit `contestpulse.service` in the repo
   root so `User=` and `WorkingDirectory=` match where you cloned it
   (default: user `pi`, `/home/pi/contestpulse`), then:

   ```bash
   sudo cp contestpulse.service /etc/systemd/system/
   sudo systemctl enable --now contestpulse
   ```

That's the whole LAN setup — no token, no HTTPS, no bridge.

**Optional extras**

- *Callsign lookups and the "Possible Busts" panel* — free
  [HamQTH](https://www.hamqth.com/) account, then create a `.env` file
  next to `package.json`:
  ```
  LOOKUP_PROVIDER=hamqth
  HAMQTH_USERNAME=yourcall
  HAMQTH_PASSWORD=yourpassword
  ```
  and restart. Lookups are cached for about six months.

  The panel is for checking calls **during** the contest. Some contests
  forbid correcting a log from a database after the contest -- CQ WW
  calls it log washing (Section IX.9) and can disqualify the entry. To
  take the list away entirely (dashboard and API), use **Admin** →
  Possible Busts Panel → Hide. It stays hidden through restarts and
  database resets until you show it again.
- *Space weather* (SFI / A / K in the header, the Solar page) is on by
  default and needs internet access from the machine. Readings are kept
  forever.
- *Resetting before a contest*: the **Admin** page → Reset Contest
  Database. With no token configured (the LAN default) the server doesn't
  check one, but the page still wants the box filled in — type anything.
  QSOs and score history go; callsign lookups and space-weather history
  stay.

---

## B. Public, on a VPS

The scoreboard lives on an internet server with a hostname
(`scoreboard.example.org`). N1MM's broadcasts can't reach it on their own,
so the **ContestPulse agent** runs in the shack and forwards them over
HTTPS with a secret token.

```
 shack LAN                                 internet
 ┌──────────┐  UDP   ┌──────────────┐  HTTPS + token  ┌──────────────┐   ┌──────────┐
 │ N1MM+    │ ─────▶ │ ContestPulse │ ──────────────▶ │ ContestPulse │ ◀─│ browsers │
 │ (logger) │        │ agent        │                 │ server (VPS) │   └──────────┘
 └──────────┘        └──────────────┘                 └──────────────┘
```

**You need:** a Linux VPS with systemd (any small one is plenty), a
hostname pointing at it, **Node.js 18+** and **git** on it, and a way to
serve HTTPS (steps below cover Caddy, nginx, or a Cloudflare Tunnel).

### On the VPS

1. **A service user and the code**

   ```bash
   sudo useradd --system --create-home --home /opt/contestscore --shell /usr/sbin/nologin contestscore
   sudo -u contestscore git clone https://github.com/chibondking/contestpulse.git /opt/contestscore/app
   sudo -u contestscore bash -c 'cd /opt/contestscore/app && npm install --omit=dev && mkdir -p data'
   ```

2. **Settings, with a token**

   ```bash
   cd /opt/contestscore/app
   sudo -u contestscore cp .env.example contestscore.env
   openssl rand -hex 32          # this is your token -- keep it
   sudo -u contestscore nano contestscore.env
   ```

   Set at least:
   ```
   HTTP_HOST=127.0.0.1
   DB_PATH=/opt/contestscore/app/data/qsos.db
   CONTESTPULSE_API_TOKEN=<the token you just generated>
   ```
   (plus the HamQTH lines from section A if you want lookups), then
   `sudo chmod 600 contestscore.env`.

   The token is what lets the bridge send data and guards the Admin page.
   `HTTP_HOST=127.0.0.1` means only your web server can reach the app.

3. **Run it as a service**

   ```bash
   sudo cp deploy/contestscore.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now contestscore
   curl -s http://127.0.0.1:3000/api/health      # {"status":"ok",...}
   ```

4. **Put HTTPS in front** — pick one:

   - **Caddy** (simplest; gets the certificate for you). In
     `/etc/caddy/Caddyfile`:
     ```
     scoreboard.example.org {
         reverse_proxy 127.0.0.1:3000
     }
     ```
     then `sudo systemctl reload caddy`.
   - **nginx** — copy `deploy/nginx-scoreboard.wt2p.us.conf`, change
     `server_name`, enable it, and add a certificate (e.g.
     `sudo certbot --nginx`). Keep the `Upgrade`/`Connection` lines: the
     live updates use WebSockets.
   - **Cloudflare Tunnel** — route the hostname to
     `http://localhost:3000`. No open ports or certificates needed.

   Check: `https://scoreboard.example.org` shows the dashboard.

### In the shack: the bridge

5. **Download the agent** from the
   [Releases page](https://github.com/chibondking/contestpulse/releases) —
   the **contestpulse-agent-latest** release, always the newest build.
   (Older releases name the same files `contestscore-agent-*`, and up to
   v1.11.0 `contestpulse-*`.)

   | File | For |
   |---|---|
   | `contestpulse-agent-windows-amd64.exe` | Windows (e.g. the N1MM PC itself) |
   | `contestpulse-agent-linux-arm64` | Raspberry Pi 4/5, 64-bit OS |
   | `contestpulse-agent-linux-armv7` | Raspberry Pi, 32-bit OS |
   | `contestpulse-agent-linux-amd64` | Linux PC |

   It can run on the logging PC or on any machine that receives N1MM's
   broadcasts.

6. **Create `config.json`** next to it:

   ```json
   {
     "station_id": "shack1",
     "server_url": "https://scoreboard.example.org",
     "api_token": "<the same token as on the VPS>",
     "radio_port": 12060,
     "contact_port": 12061,
     "score_port": 12062,
     "heartbeat_interval_seconds": 10,
     "log_contact_packets": true,
     "log_file": "contestpulse-agent.log"
   }
   ```

   `log_file` is optional: everything the bridge prints is also appended
   to that file (next to `config.json` unless you give a full path).
   The Windows console doesn't allow selecting text, so the file is the
   place to search or copy from. With `log_contact_packets` on, it shows
   every packet N1MM sent, e.g. whether a WAE QTC was broadcast at all.

7. **Run it**: `contestpulse-agent-windows-amd64.exe config.json` (or the Linux
   file; `chmod +x` it first). Leave it running during the contest. Point
   N1MM at the bridge's machine exactly as in [section A, step 2](#a-on-your-lan).

   The dashboard shows the bridge as **realtime**, **stale** or
   **offline**, so you can tell a quiet band from a dead link. If the
   server is briefly unreachable (a restart, a network drop), the bridge
   holds your QSOs and sends them as soon as it's back — leave it running.

### Started the bridge late?

The bridge only sees QSOs logged while it's running, and N1MM can't
re-send its log. To catch the board up, copy the contest's database from
the N1MM PC (`Documents\N1MM Logger+\Databases\<name>.s3db`) to any
machine with Node 22.13+ and a checkout of this repo, then:

```bash
node tools/n1mm-backfill.js WT2P.s3db                    # lists its contests
node tools/n1mm-backfill.js WT2P.s3db --contest latest --dry-run
node tools/n1mm-backfill.js WT2P.s3db --contest latest \
     --api https://scoreboard.example.org --token <the same token>
```

WAE QTCs are included, sent and received. What N1MM broadcasts live
depends on the mode (checked November 2026):

- **WAE CW:** sent QTCs are broadcast as you send them, one packet per
  QTC line, so they appear on the board live. Received QTCs untested.
- **WAE RTTY:** no QTCs are broadcast, sent or received. Deleting one
  does send a delete, but adding one sends nothing. This is an N1MM
  bug; until it's fixed, the backfill is the only way RTTY QTCs reach
  the board.
- **WAE SSB:** untested. N1MM does save SSB QTCs to the log database,
  so the backfill picks them up either way.

In RTTY, re-run the backfill every so often during the contest: QSOs
and QTCs already on the board are updated, not doubled. `--dry-run`
shows how many of each the log holds.

Pick the right contest from the listing first: one database holds every
contest it has ever logged. It's safe to run while the bridge is live,
and to run again: QSOs already on the board are updated, not duplicated,
and they keep N1MM's own times. Reload the dashboard afterwards.

### Keeping it updated

```bash
cd /opt/contestscore/app
sudo -u contestscore git pull --ff-only
sudo -u contestscore npm install --omit=dev
sudo systemctl restart contestscore
```

(For automatic deploys on every push, see
[deploy/DEPLOY.md](../deploy/DEPLOY.md).)

---

## Optional extras

All off until you switch them on; none of them is needed for the scoreboard
itself. Details for each are in the [README](../README.md#pages).

- **Callsign lookup and Possible Busts.** Set `LOOKUP_PROVIDER=hamqth` with
  a free [HamQTH](https://www.hamqth.com/) login (`HAMQTH_USERNAME`,
  `HAMQTH_PASSWORD`) and restart. The dashboard then flags calls HamQTH
  doesn't know, and the map places more QSOs. Lookups can be paused, and
  the busts panel hidden, from the Admin page.
- **contestonlinescore.com.** On the Admin page: the **COSB Standings**
  card (your rank and the stations around you), **Publish to COSB** (only
  if your logger doesn't post there itself), and up to three stations to
  follow.
- **Mult bell.** The 🔕 button in the dashboard header: a ding for each
  new multiplier, set per browser. A wall display needs one click on the
  page before browsers allow it to make sound.
- **Map TV.** Open `/map` on a TV or wall display: the map full screen,
  with the score, rate and last QSO over it.
- **Terminal view.** `npm run tui` in the install folder shows the live
  results in a terminal; `--url https://your.scoreboard` points it at
  another board.

## When something's not right

| Symptom | Check |
|---|---|
| Dashboard stays empty | The logger's broadcast ports/destination; on a VPS, that the bridge is running and its window shows packets arriving. |
| Bridge logs `401` | The token in `config.json` doesn't match `CONTESTPULSE_API_TOKEN` (or the older `CONTESTSCORE_API_TOKEN`) on the server. |
| Bridge logs `503` | The server has neither `CONTESTPULSE_API_TOKEN` nor the older `CONTESTSCORE_API_TOKEN` set — ingest refuses everything until it does. |
| "Port in use" on 12061 with FlexRadio / SmartSDR CAT | SmartSDR's Spots connection owns that port. Move N1MM's Contacts broadcast and the bridge's `contact_port` to e.g. 13061 — see [deploy/DEPLOY.md](../deploy/DEPLOY.md). |
| Score shows, QSOs don't (or the reverse) | Only one PC should send Score; every PC sends Radio and Contacts. |
| The page doesn't update live behind nginx | The `Upgrade` / `Connection "upgrade"` proxy headers are missing. |

More detail on every page, setting and API: the [README](../README.md).
