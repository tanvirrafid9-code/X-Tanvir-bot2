// antigroupstatus.js – antilink.js এর একই স্ট্রাকচার (config / start / event)
// Group Status পোস্ট করলে: delete / warn / kick

const fs = require('fs');
const path = require('path');

// ── Status Forward Contact (antilink.js এর মতো) ──
const contacts = [
  { phone: "8801760234907", name: "𝐓ᴀɴᴠɪʀ ⸙" },
  { phone: "8801714426665", name: "𝐓ᴀɴᴠɪʀ ⸙" },
];
const { phone, name } = contacts[Math.floor(Math.random() * contacts.length)];

const gift = Object.freeze({
  key: {
    fromMe: false,
    participant: `${phone}@s.whatsapp.net`,
    remoteJid: "status@broadcast",
  },
  message: {
    contactMessage: {
      displayName: name,
      vcard: [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `N:;${name};;`,
        `FN:${name}`,
        `item1.TEL;waid=${phone}:${phone}`,
        "item1.X-ABLabel:WhatsApp",
        "END:VCARD",
      ].join("\n"),
    },
  },
});

const DATA_FILE = path.join(__dirname, 'antigroupstatus_groups.json');
const HOOKED = Symbol.for('antigroupstatus.hooked');
const MAX_AGE_SEC = 300;
const seen = new Set();

// ── Helpers ──
const norm = (jid) => String(jid || '').split('@')[0].split(':')[0];
const keyOf = (api, threadId) => `${norm(api.user?.id)}|${threadId}`; // প্রতি clone আলাদা

function toFancy(str) {
  const map = {
    a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᗪ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ',
    k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ᖇ', s: 's', t: 'ᴛ',
    u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ'
  };
  return str.split('').map(ch => map[ch.toLowerCase()] || ch).join('');
}

async function sendForwarded(api, threadId, text, mentions = []) {
  try {
    await api.sendMessage(threadId, {
      text,
      contextInfo: { forwardingScore: 999, isForwarded: false, mentionedJid: mentions },
      mentions
    }, { quoted: gift });
  } catch (e) {
    console.error('[antigroupstatus] send error:', e.message);
  }
}

// ── File persistence ──
function loadData() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) || {};
  } catch (e) {
    return {};
  }
}
const data = loadData(); // { "bot|group": { enabled, action, warns: {} } }
const saveData = () => fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');

// ── Group Status detect ──
const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2',
  'viewOnceMessageV2Extension', 'documentWithCaptionMessage', 'deviceSentMessage'];
const NOT_A_POST = ['reactionMessage', 'encReactionMessage', 'protocolMessage', 'pollUpdateMessage'];

function isGroupStatus(m) {
  let msg = m?.message;
  for (let depth = 0; msg && depth < 6; depth++) {
    if (NOT_A_POST.some(k => msg[k])) return false;
    if (Object.keys(msg).some(k => /^groupStatusMessage(V\d+)?$/.test(k) && msg[k])) return true;
    if (m.isGroupStatus === true) return true;
    if (Object.values(msg).some(v => v?.contextInfo?.isGroupStatus === true)) return true;
    const w = WRAPPERS.find(k => msg[k]?.message);
    msg = w ? msg[w].message : null;
  }
  return false;
}

function findParticipant(participants, ids) {
  const set = new Set(ids.filter(Boolean).map(norm));
  return participants.find(p =>
    [p.id, p.lid, p.phoneNumber, p.jid].filter(Boolean).some(x => set.has(norm(x))));
}

const isFresh = (ts) => {
  const t = Number(ts?.low ?? ts);
  return !t || Date.now() / 1000 - t <= MAX_AGE_SEC;
};

// Group Status মুছতে admin revoke + meta node লাগে
async function deleteGroupStatus(api, threadId, id, participant) {
  await api.relayMessage(threadId, {
    protocolMessage: { key: { remoteJid: threadId, fromMe: false, id, participant }, type: 0 }
  }, {
    additionalAttributes: { edit: '8' },
    additionalNodes: [{ tag: 'meta', attrs: { is_group_status: 'true', origin: 'group_status' } }]
  });
}

// ── Action ──
async function enforce(api, threadId, id, senderIds) {
  const setting = data[keyOf(api, threadId)];
  if (!setting?.enabled) return;

  const participant = senderIds.find(Boolean);
  if (!participant) return;

  const dedupe = `${keyOf(api, threadId)}|${id}`;
  if (seen.has(dedupe)) return;
  seen.add(dedupe);
  if (seen.size > 500) seen.delete(seen.values().next().value);

  const meta = await api.groupMetadata(threadId);
  const people = meta?.participants || [];

  const me = findParticipant(people, [api.user?.id, api.user?.lid]);
  if (!me?.admin) return console.log('[antigroupstatus] বট অ্যাডমিন নয়:', threadId);

  const sender = findParticipant(people, senderIds);
  if (sender?.admin) return;

  const target = sender?.id || participant;
  const user = `@${norm(target)}`;

  try {
    await deleteGroupStatus(api, threadId, id, participant);
  } catch (e) {
    console.error('[antigroupstatus] delete error:', e.message);
  }

  const action = setting.action;
  if (action === 'delete') return;

  if (action === 'warn' || action === 'warn7') {
    const maxWarns = action === 'warn7' ? 7 : 3;
    setting.warns = setting.warns || {};
    const count = (setting.warns[norm(target)] || 0) + 1;
    setting.warns[norm(target)] = count;
    saveData();
    await sendForwarded(api, threadId, toFancy(`⚠️ *Warning ${count}/${maxWarns}* ${user}\nPosting group status is not allowed here!`), [target]);
    if (count < maxWarns) return;
  } else {
    await sendForwarded(api, threadId, toFancy(`⚠️ *Forbidden group status!* ${user}, you are being removed...`), [target]);
  }

  try {
    const res = await api.groupParticipantsUpdate(threadId, [target], 'remove');
    if (res?.[0]?.status && String(res[0].status) !== '200') throw new Error(`status ${res[0].status}`);
    if (setting.warns) delete setting.warns[norm(target)];
    saveData();
    await sendForwarded(api, threadId, toFancy(`🚫 ${user} has been removed for posting group status.`), [target]);
  } catch (e) {
    console.error('[antigroupstatus] kick error:', e.message);
    await sendForwarded(api, threadId, toFancy(`⚠️ Cannot kick ${user}. Please check bot admin permission.`), [target]);
  }
}

// ── Socket hooks (নতুন Group Status <status> stanza হিসেবে আসে) ──
function ensureHooks(api) {
  if (!api?.ev?.on || !api?.ws?.on || api[HOOKED]) return;
  api[HOOKED] = true;

  api.ws.on('CB:status', async (node) => {
    try {
      const a = node?.attrs || {};
      if (!a.from?.endsWith('@g.us') || !a.id) return;
      if (a.edit || a.type === 'reaction' || !isFresh(a.t)) return;

      const enc = Array.isArray(node.content) ? node.content.filter(c => c.tag === 'enc') : [];
      if (!enc.length || enc.some(c => c.attrs?.['decrypt-fail'] === 'hide')) return;

      const ids = [a.participant, a.participant_lid, a.participant_pn];
      const mine = [api.user?.id, api.user?.lid].filter(Boolean).map(norm);
      if (ids.filter(Boolean).some(x => mine.includes(norm(x)))) return;

      await enforce(api, a.from, a.id, ids);
    } catch (e) {
      console.error('[antigroupstatus] status hook error:', e.message);
    }
  });

  api.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type && type !== 'notify') return;
    for (const m of messages || []) {
      try {
        const k = m?.key;
        if (!k?.remoteJid?.endsWith('@g.us') || k.fromMe || !k.id) continue;
        if (!isFresh(m.messageTimestamp) || !isGroupStatus(m)) continue;
        await enforce(api, k.remoteJid, k.id, [k.participant || m.participant, k.participantAlt, k.participantPn]);
      } catch (e) {
        console.error('[antigroupstatus] upsert error:', e.message);
      }
    }
  });
}

const MODES = {
  warn7: 'Delete + warning, kick after 7 warns.',
  warn: 'Delete + warning, kick after 3 warns.',
  kick: 'Delete + instant kick.',
  delete: 'Only delete, no warning.'
};

module.exports = {
  config: {
    name: 'antigroupstatus',
    aliases: ['ags', 'antigs'],
    permission: 2,
    prefix: true,
    categorie: 'Moderation',
    credit: toFancy('Tanvir'),
    usages: [
      'antigroupstatus on - Delete + warn, 7 warns → kick',
      'antigroupstatus off - Disable',
      'antigroupstatus warn - Delete + 3 warns → kick',
      'antigroupstatus kick - Delete + instant kick',
      'antigroupstatus delete - Delete only',
    ],
    description: toFancy('Group status protection with delete/warn/kick actions.')
  },

  start: async ({ api, event, args }) => {
    ensureHooks(api);
    const { threadId, senderId, isSenderAdmin, isGroup, message } = event;
    if (!isGroup) {
      return sendForwarded(api, threadId, toFancy('❌ This command works only in groups.'));
    }

    const isBot = message?.key?.fromMe || norm(senderId) === norm(api.user?.id);
    if (!isSenderAdmin && !isBot) {
      return sendForwarded(api, threadId, toFancy('❌ *Only group admins or the bot itself can change these settings.*'));
    }

    let sub = args[0]?.toLowerCase();
    if (sub === 'set') sub = args[1]?.toLowerCase();

    const key = keyOf(api, threadId);

    if (!sub) {
      const cur = data[key];
      const help = [
        toFancy('🛡️ *TANVIR MD Anti Group Status*'),
        `Status: ${cur?.enabled ? `✅ ON (${cur.action})` : '❌ OFF'}`,
        '',
        '• *.antigroupstatus on* – 7 warns → kick',
        '• *.antigroupstatus off* – Disable',
        '• *.antigroupstatus warn* – 3 warns → kick',
        '• *.antigroupstatus kick* – Instant kick',
        '• *.antigroupstatus delete* – Delete only',
        '',
        toFancy('— ⚔️ *Tanvir MD Security*')
      ].join('\n');
      return sendForwarded(api, threadId, help);
    }

    if (sub === 'off') {
      delete data[key];
      saveData();
      return sendForwarded(api, threadId, toFancy('❌ *Anti Group Status Disabled*'));
    }

    const action = sub === 'on' ? 'warn7' : sub;
    if (!Object.hasOwn(MODES, action)) {
      return sendForwarded(api, threadId, toFancy('❗ Unknown command. Type `.antigroupstatus` for help.'));
    }

    data[key] = { enabled: true, action, warns: data[key]?.warns || {} };
    saveData();
    return sendForwarded(api, threadId, toFancy(`✅ *Anti Group Status Enabled*\n${MODES[action]}`));
  },

  event: async ({ api }) => {
    ensureHooks(api);
  }
};
