const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DEFAULT_MEMBERS = [
  { id: 'argelo', name: 'Argelo', role: 'Operations & Strategy' },
  { id: 'jay', name: 'Jay', role: 'Founder & Growth' },
  { id: 'paolo', name: 'Paolo', role: 'Delivery' },
  { id: 'vince', name: 'Vince', role: 'Sales & BD' },
  { id: 'jairus', name: 'Jairus', role: 'Marketing & Creatives' },
  { id: 'reuben', name: 'Reuben', role: 'Marketing & Content' },
  { id: 'winston', name: 'Winston', role: 'Sales' },
  { id: 'scottie', name: 'Scottie', role: 'Delivery' },
  { id: 'nholyn', name: 'Nholyn', role: 'Operations' },
  { id: 'earl', name: 'Earl', role: 'Delivery' }
];

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function makeTopic(prefix, slug) {
  const safeSlug = String(slug || 'member').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'member';
  const suffix = crypto.randomBytes(5).toString('hex');
  return `${prefix}-${safeSlug}-${suffix}`;
}

function createStore(dataDir, topicPrefix = 'spawntel-ops') {
  ensureDir(dataDir);
  const rosterPath = path.join(dataDir, 'roster.json');
  const alertsPath = path.join(dataDir, 'alerts.json');

  function loadRoster() {
    if (fs.existsSync(rosterPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(rosterPath, 'utf8'));
        if (parsed && Array.isArray(parsed.members)) {
          return parsed;
        }
      } catch {}
    }
    const seeded = {
      allTopic: makeTopic(topicPrefix, 'all-team'),
      members: DEFAULT_MEMBERS.map((m) => ({
        ...m,
        topic: makeTopic(topicPrefix, m.id),
        urgentTopic: makeTopic(topicPrefix, `${m.id}-urgent`),
        createdAt: new Date().toISOString()
      }))
    };
    saveRoster(seeded);
    return seeded;
  }

  function saveRoster(roster) {
    ensureDir(dataDir);
    fs.writeFileSync(rosterPath, JSON.stringify(roster, null, 2), 'utf8');
  }

  function addMember({ name, role }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Member name is required.');
    const cleanRole = String(role || 'Team Member').trim() || 'Team Member';
    const roster = loadRoster();
    const baseId = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'member';
    let id = baseId;
    let n = 2;
    while (roster.members.some((m) => m.id === id)) {
      id = `${baseId}-${n++}`;
    }
    const member = {
      id,
      name: cleanName,
      role: cleanRole,
      topic: makeTopic(topicPrefix, id),
      urgentTopic: makeTopic(topicPrefix, `${id}-urgent`),
      createdAt: new Date().toISOString()
    };
    const next = { ...roster, members: [...roster.members, member] };
    saveRoster(next);
    return member;
  }

  function removeMember(id) {
    const roster = loadRoster();
    const before = roster.members.length;
    const nextMembers = roster.members.filter((m) => m.id !== id);
    if (nextMembers.length === before) return false;
    saveRoster({ ...roster, members: nextMembers });
    return true;
  }

  function loadAlerts() {
    if (!fs.existsSync(alertsPath)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(alertsPath, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function recordAlert(entry) {
    const existing = loadAlerts();
    const next = [entry, ...existing].slice(0, 200);
    ensureDir(dataDir);
    fs.writeFileSync(alertsPath, JSON.stringify(next, null, 2), 'utf8');
    return entry;
  }

  return {
    loadRoster,
    saveRoster,
    addMember,
    removeMember,
    loadAlerts,
    recordAlert
  };
}

module.exports = { createStore, makeTopic };
