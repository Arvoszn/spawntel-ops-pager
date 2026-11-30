const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServerApp } = require('../src/server');

async function startTestServer(mockFetch) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spawntel-pager-test-'));
  const { server } = createServerApp({
    dataDir: tmpDir,
    passkey: 'TestOpsPass2026',
    ntfyBaseUrl: 'https://ntfy.example.test',
    fetchImpl: mockFetch
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  };
}

test('auth gate blocks unauthenticated access and accepts valid passkey', async () => {
  const srv = await startTestServer(async () => ({ ok: true, status: 200, text: async () => 'ok' }));
  try {
    const unauth = await fetch(`${srv.baseUrl}/api/roster`);
    assert.equal(unauth.status, 401);

    const badLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passkey: 'wrong' })
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passkey: 'TestOpsPass2026' })
    });
    assert.equal(goodLogin.status, 200);
    const cookie = goodLogin.headers.get('set-cookie');
    assert.ok(cookie && cookie.includes('HttpOnly') && cookie.includes('SameSite=Strict'));

    const rosterRes = await fetch(`${srv.baseUrl}/api/roster`, { headers: { Cookie: cookie.split(';')[0] } });
    assert.equal(rosterRes.status, 200);
    const roster = await rosterRes.json();
    assert.ok(Array.isArray(roster.members) && roster.members.length >= 5);
  } finally {
    await srv.close();
  }
});

test('urgent ring routes to urgentTopic with priority 5 and voice attachment uses PUT', async () => {
  const calls = [];
  const mockFetch = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, status: 200, text: async () => '{"id":"abc"}' };
  };
  const srv = await startTestServer(mockFetch);

  try {
    const login = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passkey: 'TestOpsPass2026' })
    });
    const cookie = login.headers.get('set-cookie').split(';')[0];

    // Add a custom member
    const addRes = await fetch(`${srv.baseUrl}/api/roster`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Test Dev', role: 'Engineering' })
    });
    assert.equal(addRes.status, 201);
    const { member } = await addRes.json();
    assert.ok(member.urgentTopic.includes('test-dev-urgent'));

    // Send URGENT RING with voice audio
    const fakeAudio = Buffer.from('FAKE_M4A_AUDIO_BYTES').toString('base64');
    const sendRes = await fetch(`${srv.baseUrl}/api/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        targetId: member.id,
        title: 'Urgent Ops Check-in',
        message: 'Jump on Discord now',
        priority: 'urgent',
        audioBase64: `data:audio/mp4;base64,${fakeAudio}`,
        audioExt: 'm4a'
      })
    });
    assert.equal(sendRes.status, 200);
    const sent = await sendRes.json();
    assert.equal(sent.ok, true);
    assert.equal(sent.alert.hasAudio, true);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.endsWith(member.urgentTopic));
    assert.equal(calls[0].opts.method, 'PUT');
    assert.equal(calls[0].opts.headers.Priority, '5');
    assert.ok(calls[0].opts.headers.Filename.endsWith('.m4a'));

    // Verify alert persisted in history
    const histRes = await fetch(`${srv.baseUrl}/api/alerts`, { headers: { Cookie: cookie } });
    const hist = await histRes.json();
    assert.equal(hist.alerts.length, 1);
    assert.equal(hist.alerts[0].targetLabel, 'Test Dev');
  } finally {
    await srv.close();
  }
});
