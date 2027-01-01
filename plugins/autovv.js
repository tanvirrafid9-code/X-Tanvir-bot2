const fs = require('fs');
const path = require('path');

module.exports = {
  config: {
    name: 'autovv',
    aliases: [],
    permission: 0,
    prefix: true,
    description: 'Auto send view once media to the bot inbox (on/off).',
    categories: 'Tools',
    usages: [`${global.config.PREFIX}autovv on/off`],
    credit: 'Tanvir'
  },

  start: async ({ event, api, args }) => {
    const { threadId, message, senderId } = event;
    const reply = (text) => api.sendMessage(threadId, { text }, { quoted: message });

    const botNum = api.user.id.split(':')[0].split('@')[0];
    const sender = String(senderId || '').split('@')[0].split(':')[0];
    const admins = (global.config.ADMIN_IDS || []).map(String);
    if (!(message.key.fromMe || sender === botNum || admins.includes(sender))) {
      return reply('❌ Owner only command.');
    }

    const dir = path.join(process.cwd(), 'auth_clones', botNum);
    const file = path.join(dir, 'autovv.json');
    const arg = (args[0] || '').toLowerCase();

    if (arg === 'on' || arg === 'off') {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ on: arg === 'on' }));
      return reply(arg === 'on'
        ? '✅ Auto VV is ON. New view once media will be sent to the bot inbox.'
        : '❎ Auto VV is OFF.');
    }

    let on = false;
    try { on = JSON.parse(fs.readFileSync(file, 'utf8')).on === true; } catch { }
    return reply(`👁️ Auto VV: ${on ? 'ON' : 'OFF'}\n\n${global.config.PREFIX}autovv on\n${global.config.PREFIX}autovv off`);
  }
};
