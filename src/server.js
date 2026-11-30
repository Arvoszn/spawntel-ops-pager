const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createStore } = require('./store');
const { sendNtfyAlert } = require('./ntfy');

const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB for voice recordings
const SESSION_COOKIE = 'spawntel_ops_session';

function loadDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value || ''), 'utf8').digest();
}

function safeEqual(a, b) {
  const bufA = sha256(a);
  const bufB = sha256(b);
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Payload too large (max 10 MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(body);
}

function createServerApp(options = {}) {
  const rootDir = options.rootDir || path.resolve(__dirname, '..');
  const dataDir = options.dataDir || path.join(rootDir, 'data');
  const publicDir = options.publicDir || path.join(rootDir, 'public');
  const passkey = options.passkey || process.env.OPS_PASSKEY || 'SpawntelOps2026';
  const ntfyBaseUrl = options.ntfyBaseUrl || process.env.NTFY_BASE_URL || 'https://ntfy.sh';
  const topicPrefix = options.topicPrefix || process.env.TOPIC_PREFIX || 'spawntel-ops';
  const fetchImpl = options.fetchImpl || global.fetch;

  const store = createStore(dataDir, topicPrefix);
  const validTokens = new Set();

  function isAuthed(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE];
    return Boolean(token && validTokens.has(token));
  }

  function makeCookie(token, maxAgeSec) {
    const parts = [
      `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      `Max-Age=${maxAgeSec}`
    ];
    return parts.join('; ');
  }

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = urlObj.pathname;
    const method = req.method || 'GET';

    try {
      // Health check
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, service: 'spawntel-ops-pager', ntfyBaseUrl });
      }

      // Auth endpoints
      if (method === 'GET' && pathname === '/api/auth/status') {
        return sendJson(res, 200, { authenticated: isAuthed(req) });
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        if (!body.passkey || !safeEqual(body.passkey, passkey)) {
          return sendJson(res, 401, { error: 'Invalid Operations passkey.' });
        }
        const token = crypto.randomBytes(24).toString('hex');
        validTokens.add(token);
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': makeCookie(token, 60 * 60 * 24 * 14) });
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const cookies = parseCookies(req.headers.cookie);
        if (cookies[SESSION_COOKIE]) validTokens.delete(cookies[SESSION_COOKIE]);
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': makeCookie('', 0) });
      }

      // Protected API routes
      if (pathname.startsWith('/api/')) {
        if (!isAuthed(req)) {
          return sendJson(res, 401, { error: 'Unauthorized. Sign in with Operations passkey.' });
        }

        if (method === 'GET' && pathname === '/api/roster') {
          return sendJson(res, 200, { ...store.loadRoster(), ntfyBaseUrl });
        }

        if (method === 'POST' && pathname === '/api/roster') {
          const body = await readJsonBody(req);
          const member = store.addMember({ name: body.name, role: body.role });
          return sendJson(res, 201, { ok: true, member });
        }

        if (method === 'DELETE' && pathname.startsWith('/api/roster/')) {
          const id = decodeURIComponent(pathname.slice('/api/roster/'.length));
          const removed = store.removeMember(id);
          if (!removed) return sendJson(res, 404, { error: 'Member not found.' });
          return sendJson(res, 200, { ok: true });
        }

        if (method === 'GET' && pathname === '/api/alerts') {
          return sendJson(res, 200, { alerts: store.loadAlerts() });
        }

        if (method === 'POST' && pathname === '/api/send') {
          const body = await readJsonBody(req);
          const targetId = String(body.targetId || '').trim();
          const title = String(body.title || 'Spawntel Operations Alert').trim();
          const message = String(body.message || '').trim();
          const priority = ['normal', 'high', 'urgent'].includes(body.priority) ? body.priority : 'normal';
          const soundPreset = String(body.soundPreset || 'default').trim();

          let audioBuffer = null;
          let audioFilename = null;
          if (body.audioBase64) {
            const rawB64 = String(body.audioBase64).replace(/^data:[^;]+;base64,/, '');
            audioBuffer = Buffer.from(rawB64, 'base64');
            if (audioBuffer.length === 0) audioBuffer = null;
            const ext = String(body.audioExt || 'webm').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'webm';
            audioFilename = `spawntel-voice-${Date.now()}.${ext}`;
          }

          if (!message && !audioBuffer) {
            return sendJson(res, 400, { error: 'Enter a message or record a voice note first.' });
          }

          const roster = store.loadRoster();
          const deliveries = [];

          if (targetId === 'all') {
            const targets = roster.members.length > 0
              ? roster.members.map((m) => ({
                  name: m.name,
                  topic: priority === 'urgent' ? m.urgentTopic : m.topic
                }))
              : [{ name: 'All Team', topic: roster.allTopic }];

            // Also notify shared allTopic
            targets.unshift({ name: 'All Team Channel', topic: roster.allTopic });

            for (const t of targets) {
              try {
                await sendNtfyAlert({
                  baseUrl: ntfyBaseUrl,
                  topic: t.topic,
                  title,
                  message,
                  priority,
                  soundPreset,
                  audioBuffer,
                  audioFilename,
                  fetchImpl
                });
                deliveries.push({ name: t.name, topic: t.topic, ok: true });
              } catch (err) {
                deliveries.push({ name: t.name, topic: t.topic, ok: false, error: err.message });
              }
            }
          } else {
            const member = roster.members.find((m) => m.id === targetId);
            if (!member) {
              return sendJson(res, 404, { error: 'Target team member not found.' });
            }
            const topic = priority === 'urgent' ? member.urgentTopic : member.topic;
            await sendNtfyAlert({
              baseUrl: ntfyBaseUrl,
              topic,
              title,
              message,
              priority,
              soundPreset,
              audioBuffer,
              audioFilename,
              fetchImpl
            });
            deliveries.push({ name: member.name, topic, ok: true });
          }

          const entry = store.recordAlert({
            id: crypto.randomBytes(6).toString('hex'),
            sentAt: new Date().toISOString(),
            targetId,
            targetLabel: targetId === 'all' ? 'All Team' : deliveries[0].name,
            title,
            message: message || '(Voice message)',
            priority,
            soundPreset,
            hasAudio: Boolean(audioBuffer),
            audioBytes: audioBuffer ? audioBuffer.length : 0,
            okCount: deliveries.filter((d) => d.ok).length,
            totalCount: deliveries.length,
            deliveries
          });

          return sendJson(res, 200, { ok: true, alert: entry });
        }

        return sendJson(res, 404, { error: 'API route not found.' });
      }

      // Serve static UI
      if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        const htmlPath = path.join(publicDir, 'index.html');
        const html = fs.readFileSync(htmlPath, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate'
        });
        return res.end(html);
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Internal server error.' });
    }
  });

  return { server, store };
}

if (require.main === module) {
  const rootDir = path.resolve(__dirname, '..');
  loadDotEnv(path.join(rootDir, '.env'));
  const port = Number(process.env.PORT || 4350);
  const host = process.env.HOST || '127.0.0.1';
  const { server } = createServerApp({ rootDir });
  server.listen(port, host, () => {
    console.log(`Spawntel Ops Pager listening on http://${host}:${port}`);
  });
}

module.exports = { createServerApp };
