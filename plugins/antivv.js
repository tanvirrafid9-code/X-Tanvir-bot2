const fs = require('fs');
const path = require('path');

const digits = (j) => String(j || '').split('@')[0].split(':')[0];
const botNumber = (sock) => digits(sock.user.id);
const fileOf = (sock) => path.join(process.cwd(), 'auth_clones', botNumber(sock), 'antivv.json');
const load = (sock) => {
  try { return JSON.parse(fs.readFileSync(fileOf(sock), 'utf8')); } catch { return {}; }
};
const isAdmin = async (sock, groupId, userId) => {
  const { participants } = await sock.groupMetadata(groupId);
  return participants.some(p => p.admin &&
    [p.id, p.lid, p.jid, p.phoneNumber].some(j => j && digits(j) === digits(userId)));
};

module.exports = {
  config: {
    name: 'antivv',
    aliases: [],
    permission: 0,
    prefix: true,
    description: 'Auto delete view once messages in a group (on/off).',
    categories: 'Group',
    usages: [`${global.config.PREFIX}antivv on/off`],
    credit: 'Tanvir'
  },

  start: async ({ event, api, args }) => {
    const { threadId, message, senderId } = event;
    const reply = (text) => api.sendMessage(threadId, { text }, { quoted: message });

    if (!threadId.endsWith('@g.us')) return reply('❌ This command works in groups only.');

    const owners = [botNumber(api), ...(global.config.ADMIN_IDS || []).map(String)];
    const allowed = message.key.fromMe || owners.includes(digits(senderId)) ||
      await isAdmin(api, threadId, message.key.participant || senderId);
    if (!allowed) return reply('❌ Admin only command.');

    const data = load(api);
    const arg = (args[0] || '').toLowerCase();

    if (arg === 'on' || arg === 'off') {
      if (arg === 'on') data[threadId] = true;
      else delete data[threadId];
      fs.mkdirSync(path.dirname(fileOf(api)), { recursive: true });
      fs.writeFileSync(fileOf(api), JSON.stringify(data));
      return reply(arg === 'on'
        ? '✅ Anti VV is ON. View once messages will be deleted (bot must be admin).'
        : '❎ Anti VV is OFF.');
    }

    return reply(`🚫 Anti VV: ${data[threadId] ? 'ON' : 'OFF'}\n\n${global.config.PREFIX}antivv on\n${global.config.PREFIX}antivv off`);
  },

  // main.js থেকে প্রতিটা view once মেসেজে কল হয়
  onViewOnce: async (sock, m) => {
    const groupId = m.key.remoteJid;
    if (m.key.fromMe || !groupId?.endsWith('@g.us') || !load(sock)[groupId]) return;
    if (await isAdmin(sock, groupId, m.key.participant)) return; // admin-দের টা ডিলিট হবে না
    await sock.sendMessage(groupId, { delete: m.key });
  }
};
