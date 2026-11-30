const PRIORITY_MAP = {
  normal: { num: '3', tag: 'bell', label: 'Normal' },
  high: { num: '4', tag: 'warning', label: 'High' },
  urgent: { num: '5', tag: 'rotating_light,loudspeaker', label: 'URGENT RING' }
};

function sanitizeHeader(value, maxLen = 180) {
  return String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .slice(0, maxLen);
}

async function sendNtfyAlert({
  baseUrl,
  topic,
  title,
  message,
  priority = 'normal',
  soundPreset = 'default',
  audioBuffer = null,
  audioFilename = null,
  fetchImpl = global.fetch
}) {
  const cleanBase = String(baseUrl || 'https://ntfy.sh').replace(/\/+$/, '');
  const cleanTopic = String(topic || '').trim();
  if (!cleanTopic) throw new Error('Target topic is required.');

  const prio = PRIORITY_MAP[priority] || PRIORITY_MAP.normal;
  const endpoint = `${cleanBase}/${encodeURIComponent(cleanTopic)}`;

  const tags = [prio.tag];
  if (audioBuffer) tags.push('microphone');
  if (soundPreset && soundPreset !== 'default') tags.push(sanitizeHeader(soundPreset, 30));

  const headers = {
    Title: sanitizeHeader(title || 'Spawntel Operations Alert', 120),
    Priority: prio.num,
    Tags: tags.join(',')
  };

  let method = 'POST';
  let body;

  if (audioBuffer && audioBuffer.length > 0) {
    method = 'PUT';
    headers.Filename = sanitizeHeader(audioFilename || 'spawntel-voice-alert.m4a', 80);
    if (message && String(message).trim()) {
      headers.Message = sanitizeHeader(message, 400);
    } else {
      headers.Message = 'Voice message from Spawntel Operations. Tap to play.';
    }
    body = audioBuffer;
  } else {
    body = String(message || '').trim() || 'Spawntel Operations ping. Check in now.';
  }

  const res = await fetchImpl(endpoint, { method, headers, body });
  const text = await res.text().catch(() => '');
  if (!res.ok) {
    throw new Error(`ntfy returned HTTP ${res.status}: ${text.slice(0, 160)}`);
  }

  return {
    ok: true,
    status: res.status,
    topic: cleanTopic,
    priority: prio.label,
    hasAudio: Boolean(audioBuffer && audioBuffer.length > 0)
  };
}

module.exports = { sendNtfyAlert, PRIORITY_MAP };
