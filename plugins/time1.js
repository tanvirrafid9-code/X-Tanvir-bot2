// File: time.js
// Time & Date command with fancy formatting and timezone support (12-hour format)

const moment = require('moment-timezone');

// ছোট থেকে বড় ফন্ট ম্যাপিং (সুপারস্ক্রিপ্ট)
const smallSuperscript = {
  '0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹',
  ':':'꞉','-':'⁻'
};

// স্মল ক্যাপস ফন্ট ম্যাপিং
const fancySmallCaps = {
  'a':'ᴀ','b':'ʙ','c':'ᴄ','d':'ᴅ','e':'ᴇ','f':'ғ','g':'ɢ','h':'ʜ','i':'ɪ','j':'ᴊ',
  'k':'ᴋ','l':'ʟ','m':'ᴍ','n':'ɴ','o':'ᴏ','p':'ᴘ','q':'ǫ','r':'ʀ','s':'s','t':'ᴛ',
  'u':'ᴜ','v':'ᴠ','w':'ᴡ','x':'x','y':'ʏ','z':'ᴢ'
};

function toSuperscript(str) {
  return str.split('').map(ch => smallSuperscript[ch] || ch).join('');
}

function toSmallCaps(str) {
  return str.split('').map(ch => fancySmallCaps[ch.toLowerCase()] || ch).join('');
}

// টাইমজোন ম্যাপিং (কান্ট্রি নাম -> টাইমজোন)
const timezones = {
  'bangladesh': 'Asia/Dhaka',
  'bd': 'Asia/Dhaka',
  'dhaka': 'Asia/Dhaka',
  'london': 'Europe/London',
  'uk': 'Europe/London',
  'usa': 'America/New_York',
  'ny': 'America/New_York',
  'india': 'Asia/Kolkata',
  'pakistan': 'Asia/Karachi',
  'dubai': 'Asia/Dubai',
  'japan': 'Asia/Tokyo',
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

// 🔁 ২৪-ঘন্টা থেকে ১২-ঘন্টা রূপান্তর (02 -> 02, 14 -> 02)
function to12HourFormat(hour24) {
  let hour12 = hour24 % 12;
  if (hour12 === 0) hour12 = 12;
  return hour12.toString().padStart(2, '0');
}

module.exports = {
  config: {
    name: "time",
    aliases: ["date", "TIME", "DATE"],
    permission: 0,
    prefix: true,
    categorie: 'Utility',
    credit: 'Developed by Mohammad Tanvir', // ✅ পরিবর্তিত
    usages: [
      `${global.prefix}time - Shows current Bangladesh time & date (12-hour)`,
      `${global.prefix}time london - Shows London time & date`,
      `${global.prefix}date - Shows current date & time (Bangladesh)`,
      `${global.prefix}date usa - Shows USA date & time`
    ]
  },

  run: async (api, message, args) => {
    const sock = api;
    try {
      // কমান্ডের নাম বের করা (time বা date)
      const commandText = message.message?.extendedTextMessage?.text || message.message?.conversation || '';
      const cmd = commandText.startsWith(global.prefix) 
        ? commandText.slice(global.prefix.length).trim().split(' ')[0].toLowerCase()
        : 'time';
      
      // দেশের নাম আর্গুমেন্ট থেকে নেওয়া
      const country = args[0] || '';
      const tz = getTimezone(country);
      const countryName = getCountryName(tz);
      
      const now = moment().tz(tz);
      const hour24 = parseInt(now.format('HH'), 10);
      const hour12 = to12HourFormat(hour24);
      const minute = now.format('mm');
      const second = now.format('ss');
      const time12 = `${hour12}:${minute}:${second}`; // ১২-ঘন্টা ফরম্যাট
      const date = now.format('DD-MM-YYYY');
      
      // পুশনেম বের করা (যে কমান্ড দিয়েছে তার নাম)
      const pushName = message.pushName || 'User';
      
      // হেডার তৈরি
      const header = `ʜɪ 🪐 ${toSmallCaps(pushName)}\nᴀᴋᴏɴ ${toSmallCaps(countryName)} ${toSmallCaps(cmd === 'time' ? 'ᴛɪᴍᴇ' : 'ᴅᴀᴛᴇ')}\n`;
      
      let replyMsg = '';
      
      if (cmd === 'time') {
        // সময় কে আলাদা আলাদা ব্যাকটিক ব্লকে বড় করে দেখানো
        const [h, m, s] = time12.split(':');
        replyMsg = header + `\`${h}\`:\`${m}\`:\`${s}\`\n`;
        replyMsg += `> ᴅᴀᴛᴇ: ${toSuperscript(date)}`;
      } else { // .date কমান্ড
        replyMsg = header + `\`${date}\`\n`;
        replyMsg += `> ᴛɪᴍᴇ: ${toSuperscript(time12)}`;
      }
      
      // মেনশন সহ পাঠানো
      const senderId = message.key.participant || message.key.remoteJid;
      await sock.sendMessage(message.key.remoteJid, {
        text: replyMsg,
        mentions: [senderId]
      });
    } catch (err) {
      console.error('Time plugin error:', err);
      await sock.sendMessage(message.key.remoteJid, { text: '❌ সময় বের করতে সমস্যা হয়েছে।' });
    }
  }
};