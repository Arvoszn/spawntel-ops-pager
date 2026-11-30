# Spawntel Ops Pager

Mobile operations paging console for **Spawntel** that sends instant notifications, **urgent ring alerts**, and **recorded voice messages** to team members on **both iPhone (iOS) and Android**, even when the app is closed.

## What It Does

* **Works on iOS + Android with zero $99 Apple App Store gate:** Delivers native background push notifications via [ntfy](https://ntfy.sh) (free open-source app on the Apple App Store and Google Play Store).
* **Two-tier ringing per member:** Every member gets a private **Normal** channel and a private **Urgent Ring** channel. Members set a loud custom alarm/ringtone on their Urgent Ring channel so urgent ops pings wake their phone immediately.
* **Built-in browser voice recorder:** Record voice instructions straight from your laptop or iPhone browser (`MediaRecorder`) and attach them directly to the push notification for one-tap playback.
* **Owner-locked Operations Console:** Passkey-protected (`HttpOnly`, `SameSite=Strict` cookie), private randomized topic names (never committed to git), and a persistent delivery history log.
* **Zero dependencies:** Pure Node.js (`>= 20`), no `npm install` required.

## Quick Start (Operations Host)

1. Copy `.env.example` to `.env` and set your `OPS_PASSKEY`:
   ```powershell
   copy .env.example .env
   ```
2. Start the console:
   ```powershell
   npm start
   ```
3. Open `http://127.0.0.1:4350` (or expose it via Cloudflare Tunnel at e.g. `ops.spawntel.com` so you can also trigger alerts from your own phone).
4. Click **Team Phone Setup** to copy each team member's private Normal and Urgent Ring channels, then share [TEAM-SETUP.md](TEAM-SETUP.md) with the team.

## Run Tests

```powershell
npm test
```

## Security Notes

* `.env` and `data/` (containing your team's private `ntfy` topics and alert history) are gitignored and must never be committed.
* Anyone who knows a public `ntfy.sh` topic name can post to it, which is why this app auto-generates random hex suffixes per member and keeps `data/roster.json` local/private.
