# Spawntel Team Phone Setup (iPhone & Android)

Follow these steps once (takes about 60 seconds). After this, you will receive Spawntel Operations alerts, urgent rings, and voice messages **even when the app is closed**.

## Step 1: Install the free `ntfy` app

* **iPhone (iOS):** Search **`ntfy`** on the Apple App Store (by Philipp Heckel) and install it.
* **Android:** Search **`ntfy`** on the Google Play Store (by Philipp Heckel) and install it.

Open the app and tap **Allow Notifications** when prompted.

## Step 2: Subscribe to your Spawntel channels

Argelo (Operations) will send you **3 private channel names**:
1. Your **Normal** channel (e.g. `spawntel-ops-paolo-xxxxx`)
2. Your **Urgent Ring** channel (e.g. `spawntel-ops-paolo-urgent-xxxxx`)
3. The **All Team** channel (e.g. `spawntel-ops-all-team-xxxxx`)

In the `ntfy` app:
1. Tap **`+`** (Subscribe to topic).
2. Paste the channel name and tap **Subscribe**.
3. Repeat for all 3 channels.

## Step 3: Set your Custom Ring / Alarm Sound (for Urgent Rings)

### On Android (full custom MP3 / ringtone support)
1. Open the **`ntfy`** app -> tap your **Urgent Ring** channel -> tap the **3 dots (menu)** -> **Subscription settings**.
2. Turn **Instant delivery** ON (and allow background/unrestricted battery for `ntfy` in Android Settings).
3. Tap **Notification sound / Channel settings** -> pick any loud **Alarm / Ringtone / custom MP3** on your phone.
4. Set vibration to **ON** and allow **Override Do Not Disturb** if desired.

### On iPhone (iOS)
1. Open the **`ntfy`** app -> tap **Settings** -> make sure **Notification sound** is set to a loud alert tone.
2. Open iPhone **Settings -> Notifications -> ntfy**:
   * Turn **Allow Notifications** ON.
   * Enable **Lock Screen**, **Notification Center**, and **Banners** (set Banner Style to **Persistent**).
   * Turn **Sounds** and **Time Sensitive Notifications** ON so Urgent Ring alerts cut through Focus modes.

## Step 4: Test it
Message Argelo **"ready"** so he can fire a 1-second test ping and voice note to confirm your phone rings while the app is closed.
