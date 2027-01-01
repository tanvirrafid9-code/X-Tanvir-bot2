// File: yearmonth.js
// Year & Month commands with fancy formatting and timezone support

const moment = require('moment-timezone');

// Number to superscript
const superscriptMap = {
  '0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹'
};

// Small caps mapping
const smallCapsMap = {
  'a':'ᴀ','b':'ʙ','c':'ᴄ','d':'ᴅ','e':'ᴇ','f':'ғ','g':'ɢ','h':'ʜ',
  'i':'ɪ','j':'ᴊ','k':'ᴋ','l':'ʟ','m':'ᴍ','n':'ɴ','o':'ᴏ','p':'ᴘ',
  'q':'ǫ','r':'ʀ','s':'s','t':'ᴛ','u':'ᴜ','v':'ᴠ','w':'ᴡ','x':'x',
  'y':'ʏ','z':'ᴢ'
};

function toSuperscript(str) {
  return str.split('').map(ch => superscriptMap[ch] || ch).join('');
}

function toSmallCaps(str) {
  return str.split('').map(ch => smallCapsMap[ch.toLowerCase()] || ch).join('');
}

// Timezone mappings
const timezones = {
  'bangladesh': 'Asia/Dhaka', 'bd': 'Asia/Dhaka', 'dhaka': 'Asia/Dhaka',
  'london': 'Europe/London', 'uk': 'Europe/London',
  'usa': 'America/New_York', 'ny': 'America/New_York',
  'india': 'Asia/Kolkata', 'pakistan': 'Asia/Karachi',
  'dubai': 'Asia/Dubai', 'japan': 'Asia/Tokyo',
  'australia': 'Australia/Sydney'
};

function getTimezone(country) {
  if (!country) return 'Asia/Dhaka';
  const key = country.toLowerCase().trim();
  return timezones[key] || 'Asia/Dhaka';
}

function getCountryName(tz) {
  const entry = Object.entries(timezones).find(([k, v]) => v === tz);
  return entry ? entry[0].charAt(0).toUpperCase() + entry[0].slice(1) : 'Bangladesh';
}

// Month name to small caps + bullet
function formatMonthName(month, withBullet = true) {
  const small = toSmallCaps(month);
  return withBullet ? `•${small}` : small;
}

module.exports = {
  config: {
    name: "year",
    aliases: ["years", "month", "months"],
    permission: 0,
    prefix: true,
    category: 'Utility',
    credit: 'Developed by Mohammad Tanvir',
    usages: [
      `${global.prefix}year - Show current year (Bangladesh)`,
      `${global.prefix}year london - Show year in London`,
      `${global.prefix}month - Show current month (Bangladesh)`,
      `${global.prefix}month japan - Show month in Japan`
    ]
  },

  run: async (api, message, args) => {
    const sock = api;
    try {
      // Detect command name from actual message text
      const commandText = message.message?.extendedTextMessage?.text || message.message?.conversation || '';
      let cmd = '';
      if (commandText.startsWith(global.prefix)) {
        const parts = commandText.slice(global.prefix.length).trim().split(/\s+/);
        cmd = parts[0].toLowerCase();
      }
      if (!cmd) return;

      // Determine if it's year or month command
      const isYearCmd = cmd === 'year' || cmd === 'years';
      const isMonthCmd = cmd === 'month' || cmd === 'months';
      if (!isYearCmd && !isMonthCmd) return;

      // Get country from args
      const country = args[0] || '';
      const tz = getTimezone(country);
      const countryName = getCountryName(tz);

      const now = moment().tz(tz);
      const year = now.format('YYYY');
      const monthFull = now.format('MMMM'); // e.g., "June"
      const monthUpper = monthFull.toUpperCase(); // "JUNE"

      // Sender info
      const pushName = message.pushName || 'User';
      const senderId = message.key.participant || message.key.remoteJid;

      // Build header and footer
      let header = `ʜɪ 🪐 ${toSmallCaps(pushName)}\nᴀᴋᴏɴ ${toSmallCaps(countryName)} `;
      let replyMsg = '';

      if (isYearCmd) {
        header += `${toSmallCaps('ʏᴇᴀʀ')}\n`;
        // Main: year in code block
        replyMsg = header + `\`\`\`${year}\`\`\`\n`;
        // Footer: month in small caps
        replyMsg += `> ᴍᴏɴᴛʜ: ${toSmallCaps(monthUpper)}`;
      } else { // month command
        header += `${toSmallCaps('ᴍᴏɴᴛʜ')}\n`;
        // Main: month with bullet in code block
        const formattedMonth = formatMonthName(monthUpper, true);
        replyMsg = header + `\`\`\`${formattedMonth}\`\`\`\n`;
        // Footer: year in superscript
        replyMsg += `> ʏᴇᴀʀ: ${toSuperscript(year)}`;
      }

      // Prepare context info for quoted reply if the user is replying to a message
      const contextInfo = {
        isForwarded: true,
        forwardingScore: 999,
        mentionedJid: [senderId]
      };

      // If the incoming message is a reply to another message, quote that original message
      const quotedMsg = message.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      if (quotedMsg && Object.keys(quotedMsg).length > 0) {
        contextInfo.quotedMessage = quotedMsg;
        contextInfo.participant = message.key.participant || message.key.remoteJid;
        contextInfo.stanzaId = message.message.extendedTextMessage.contextInfo.stanzaId;
      }

      await sock.sendMessage(message.key.remoteJid, {
        text: replyMsg,
        contextInfo: contextInfo
      });
    } catch (err) {
      console.error('Year/Month plugin error:', err);
      await sock.sendMessage(message.key.remoteJid, { text: '❌ Failed to get year/month.' });
    }
  }
};