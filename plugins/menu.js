const axios = require("axios");
const os = require("os");
const fs = require("fs");
const path = require("path");

// ── gifted-btns (button support) ──
let sendButtons = null;
try {
  ({ sendButtons } = require("gifted-btns"));
} catch (e) {
  console.warn("⚠️ menu: gifted-btns not installed, buttons will be skipped.");
  sendButtons = null;
}

// Helper: format uptime
function formatUptime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return `${hours}h ${minutes}m ${secs}s`;
}

// Helper: format memory
function formatMemory(bytes) {
  return (bytes / (1024 ** 3)).toFixed(2);
}

// Read more hide system
const readMore = String.fromCharCode(8206).repeat(4001);

// Small caps converter
function toSmallCaps(str) {
  const map = {
    'a': 'ᴀ', 'b': 'ʙ', 'c': 'ᴄ', 'd': 'ᴅ', 'e': 'ᴇ', 'f': 'ꜰ', 'g': 'ɢ', 'h': 'ʜ',
    'i': 'ɪ', 'j': 'ᴊ', 'k': 'ᴋ', 'l': 'ʟ', 'm': 'ᴍ', 'n': 'ɴ', 'o': 'ᴏ', 'p': 'ᴘ',
    'q': 'ǫ', 'r': 'ʀ', 's': 's', 't': 'ᴛ', 'u': 'ᴜ', 'v': 'ᴠ', 'w': 'ᴡ', 'x': 'x',
    'y': 'ʏ', 'z': 'ᴢ'
  };
  return str.split('').map(ch => map[ch.toLowerCase()] || ch).join('');
}

// Channel + Footer defaults
const DEFAULT_CHANNEL_URL = "https://whatsapp.com/channel/0029VbCETMz30LKW9IApzt2W";
const DEFAULT_FOOTER = "ᴩᴏᴡᴇʀᴇᴅ ʙʏ ᴛᴀɴᴠɪʀ-ᴍᴅ";

module.exports = {
  config: {
    name: "menu",
    aliases: [],
    permission: 0,
    prefix: true,
    description: 'Show all available commands.',
    category: 'Utility',
    credit: 'Developed by Mohammad Tanvir',
    usages: ['menu'],
  },

  start: async ({ event, api, args, loadcmd }) => {
    const sock = api;
    if (event.react) {
      await event.react('📃').catch(err => console.error('React error:', err.message));
    }

    const { threadId, getPrefix, senderId } = event;
    const getAllCommands = () => loadcmd.map((plugin) => plugin.config);
    const commands = getAllCommands();

    const prefix = await getPrefix(threadId);
    const globalPrefix = global.config.PREFIX;

    const botNumber = api.user.id.split(':')[0];

    let userConfig = null;
    if (botNumber && botNumber !== "unknown") {
      const configPath = path.join(process.cwd(), 'auth_clones', botNumber, 'userConfig.json');
      if (fs.existsSync(configPath)) {
        try {
          userConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        } catch (e) {}
      }
    }

    const botName = (userConfig && userConfig.botName) ? userConfig.botName : (global.config.botName || "TANVIR-MD");
    const ownerName = (userConfig && userConfig.botOwner) ? userConfig.botOwner : (global.config.botOwner || "Tanvir");
    const mode = (userConfig && userConfig.mode) ? userConfig.mode.toUpperCase() : "PUBLIC";
    const helpPicUrl = (userConfig && userConfig.botPic) ? userConfig.botPic : global.config.helpPic;
    const botVersion = (userConfig && userConfig.botVersion) ? userConfig.botVersion : (global.config.version || "1.0.0");

    const channelJid = (userConfig && userConfig.channelJid)
      ? userConfig.channelJid
      : '120363429548921638@newsletter';
    const channelName = (userConfig && userConfig.channelName)
      ? userConfig.channelName
      : 'TANVIR-MD';
    const isForwarded = (userConfig && typeof userConfig.channelForwardEnabled !== 'undefined')
      ? userConfig.channelForwardEnabled
      : true;

    // ── Footer + Channel URL ──
    const channelUrl = (userConfig && userConfig.channelUrl)
      ? userConfig.channelUrl
      : DEFAULT_CHANNEL_URL;
    const footerText = (userConfig && userConfig.footerText)
      ? userConfig.footerText
      : DEFAULT_FOOTER;

    const uptimeSec = process.uptime();
    const uptimeStr = formatUptime(uptimeSec);
    const usedRamGB = formatMemory(process.memoryUsage().rss);
    const totalRamGB = formatMemory(os.totalmem());
    const timezone = global.config.timeZone || "Asia/Dhaka";
    const currentTime = new Date().toLocaleTimeString("en-US", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true
    });

    let pushname = "";
    if (event.pushName) pushname = event.pushName;
    else if (event.sender?.pushName) pushname = event.sender.pushName;
    else if (event.message?.pushName) pushname = event.message.pushName;
    else if (event.senderName) pushname = event.senderName;
    else if (event.author) pushname = event.author;
    if (!pushname || pushname.trim() === "") {
      if (senderId) pushname = `@${senderId.split('@')[0]}`;
      else pushname = "User";
    }

    const totalCommands = commands.length;

    let botNumberForDisplay = api.user.id;
    const gift = {
      key: {
        fromMe: false,
        participant: `0@s.whatsapp.net`,
        remoteJid: "status@broadcast",
      },
      message: {
        contactMessage: {
          displayName: botName,
          vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;a,;;;\nFN:${botName}\nitem1.TEL;waid=${botNumberForDisplay.split('@')[0]}:${botNumberForDisplay.split('@')[0]}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
        },
      },
    };

    let messagePayload = {
      contextInfo: {
        forwardingScore: 999,
        isForwarded: isForwarded,
        mentionedJid: [senderId]
      }
    };

    if (isForwarded) {
      messagePayload.contextInfo.forwardedNewsletterMessageInfo = {
        newsletterJid: channelJid,
        newsletterName: channelName,
        serverMessageId: 143
      };
    }

    // ── Response text ──
    let responseText = `*╭───【💫Cᴏᴍᴍᴀɴᴅs Pᴀɴᴇʟ】───✰*
*┃🕊️ Bᴏᴛ Nᴀᴍᴇ   : ${botName}*
*┃💗 Pʀᴇꜰɪx     : ${prefix}*
*┃🛡️ Mᴏᴅᴇ       : ${mode}*
*┃✨ Uᴘᴛɪᴍᴇ     : ${uptimeStr}*
*┃🌸 Rᴀᴍ       : ${usedRamGB} / ${totalRamGB} GB*
*┃📌 Vᴇʀꜱɪᴏɴ    : ${botVersion}*
*┃🕐 Tɪᴍᴇ      : ${currentTime}*
*┃👤 Uꜱᴇʀ      : ${pushname}*
*┃🔐ᴜʀʟ       :t.me/Dxtanvir_bot*
*┃🔑 Oᴡɴᴇʀ     : ${ownerName}*
*┃💗 ◊ᗪᴇᴠᴇʟᴏᴩᴇʀ : ◊ ᗪ-x — ا ᴛ*
*┃📦 Cᴏᴍᴍᴀɴᴅꜱ  : ${totalCommands}*
*╰─────────────────╯*
${readMore}
*╭───【📚 Hᴏᴡ tᴏ Uꜱᴇ】───✰*
*┃ ✧ ${prefix}help <command> → Details*
*╰─────────────────╯*
╭───【🔧 Oᴡɴᴇʀ】───✰
> ┃✧ *${prefix}${toSmallCaps('setbotname')}*
> ┃✧ *${prefix}${toSmallCaps('setbotpic')}*
> ┃✧ *${prefix}${toSmallCaps('setbotinfo')}*
> ┃✧ *${prefix}${toSmallCaps('setbotinfopic')}*
╰─────────────────╯
╭───【⚙️ Bᴏᴛ Mᴏᴅᴇ】───✰
> ┃✧ *${prefix}${toSmallCaps('mode')}*
╰─────────────────╯
╭───【✨ Aɪ & Fᴜɴ】───✰
> ┃✧ *${prefix}${toSmallCaps('ai')}*
> ┃✧ *${prefix}${toSmallCaps('assalamualaikum')}*
> ┃✧ *${prefix}${toSmallCaps('quran')}*
> ┃✧ *${prefix}${toSmallCaps('baby')}*
> ┃✧ *${prefix}${toSmallCaps('bot')}*
> ┃✧ *${prefix}${toSmallCaps('whois')}*
> ┃✧ *${prefix}${toSmallCaps('gpt5')}*
> ┃✧ *${prefix}${toSmallCaps('chatgpt')}*
> ┃✧ *${prefix}${toSmallCaps('coplitai')}*
> ┃✧ *${prefix}${toSmallCaps('gemini')}*
> ┃✧ *${prefix}${toSmallCaps('googlesearch')}*
> ┃✧ *${prefix}${toSmallCaps('removebg')}*
> ┃✧ *${prefix}${toSmallCaps('happy')}*
> ┃✧ *${prefix}${toSmallCaps('sad')}*
> ┃✧ *${prefix}${toSmallCaps('heart')}*
> ┃✧ *${prefix}${toSmallCaps('shy')}*
> ┃✧ *${prefix}${toSmallCaps('moon')}*
> ┃✧ *${prefix}${toSmallCaps('confused')}*
> ┃✧ *${prefix}${toSmallCaps('angry')}*
> ┃✧ *${prefix}${toSmallCaps('hug')}*
> ┃✧ *${prefix}${toSmallCaps('kiss')}*
> ┃✧ *${prefix}${toSmallCaps('cry')}*
> ┃✧ *${prefix}${toSmallCaps('kick')}*
> ┃✧ *${prefix}${toSmallCaps('hot')}*
> ┃✧ *${prefix}${toSmallCaps('nikel')}*
> ┃✧ *${prefix}${toSmallCaps('pai')}*
╰─────────────────╯
╭───【🛡️ Mᴏᴅᴇʀᴀᴛɪᴏɴ】───✰
> ┃✧ *${prefix}${toSmallCaps('antilink')}*
> ┃✧ *${prefix}${toSmallCaps('antispamkick')}*
> ┃✧ *${prefix}${toSmallCaps('antistatus')}*
> ┃✧ *${prefix}${toSmallCaps('antigroupstatus')}*
> ┃✧ *${prefix}${toSmallCaps('antisticker')}*
> ┃✧ *${prefix}${toSmallCaps('antidelete')}*
> ┃✧ *${prefix}${toSmallCaps('antiimage')}*
> ┃✧ *${prefix}${toSmallCaps('antibadword')}*
> ┃✧ *${prefix}${toSmallCaps('antipromote')}*
> ┃✧ *${prefix}${toSmallCaps('antimention')}*
> ┃✧ *${prefix}${toSmallCaps('antitag')}*
> ┃✧ *${prefix}${toSmallCaps('antimedia')}*
> ┃✧ *${prefix}${toSmallCaps('antivv')}*
> ┃✧ *${prefix}${toSmallCaps('antivoice')}*
> ┃✧ *${prefix}${toSmallCaps('antiemoji')}*
> ┃✧ *${prefix}${toSmallCaps('antiforward')}*
> ┃✧ *${prefix}${toSmallCaps('delete')}*
> ┃✧ *${prefix}${toSmallCaps('warn')}*
╰─────────────────╯
╭───【🔥 Gʀᴏᴜᴘ Cᴏɴᴛʀᴏʟ】───✰
> ┃✧ *${prefix}${toSmallCaps('invite')}*
> ┃✧ *${prefix}${toSmallCaps('add')}*
> ┃✧ *${prefix}${toSmallCaps('kick')}*
> ┃✧ *${prefix}${toSmallCaps('kickall')}*
> ┃✧ *${prefix}${toSmallCaps('promote')}*
> ┃✧ *${prefix}${toSmallCaps('demote')}*
> ┃✧ *${prefix}${toSmallCaps('demoteall')}*
> ┃✧ *${prefix}${toSmallCaps('lock')}*
> ┃✧ *${prefix}${toSmallCaps('user')}*
> ┃✧ *${prefix}${toSmallCaps('adminmention')}*
> ┃✧ *${prefix}${toSmallCaps('poll')}*
> ┃✧ *${prefix}${toSmallCaps('groupstatus')}*
> ┃✧ *${prefix}${toSmallCaps('group')}*
> ┃✧ *${prefix}${toSmallCaps('groupstats')}*
> ┃✧ *${prefix}${toSmallCaps('acceptall')}*
╰─────────────────╯
╭───【⚙️ Aᴅᴍɪɴ】───✰
> ┃✧ *${prefix}${toSmallCaps('resetwelcome')}*
> ┃✧ *${prefix}${toSmallCaps('setwelcome')}*
> ┃✧ *${prefix}${toSmallCaps('resetgoodbye')}*
> ┃✧ *${prefix}${toSmallCaps('setgoodbye')}*
> ┃✧ *${prefix}${toSmallCaps('admin')}*
> ┃✧ *${prefix}${toSmallCaps('broadcast')}*
> ┃✧ *${prefix}${toSmallCaps('approve')}*
> ┃✧ *${prefix}${toSmallCaps('clean')}*
> ┃✧ *${prefix}${toSmallCaps('eval')}*
> ┃✧ *${prefix}${toSmallCaps('clearsession')}*
> ┃✧ *${prefix}${toSmallCaps('modadmin')}*
> ┃✧ *${prefix}${toSmallCaps('restart')}*
> ┃✧ *${prefix}${toSmallCaps('shell')}*
> ┃✧ *${prefix}${toSmallCaps('runtime')}*
> ┃✧ *${prefix}${toSmallCaps('uptime')}*
╰─────────────────╯
╭───【🎬 Mᴇᴅɪᴀ】───✰
> ┃✧ *${prefix}${toSmallCaps('alldown')}*
> ┃✧ *${prefix}${toSmallCaps('gif')}*
> ┃✧ *${prefix}${toSmallCaps('play')}*
> ┃✧ *${prefix}${toSmallCaps('song')}*
> ┃✧ *${prefix}${toSmallCaps('spotify')}*
> ┃✧ *${prefix}${toSmallCaps('tts')}*
╰─────────────────╯
╭───【🔧 Aᴜᴛᴏ/Rᴇᴀᴄᴛɪᴏɴ】───✰
> ┃✧ *${prefix}${toSmallCaps('autoreact')}*
> ┃✧ *${prefix}${toSmallCaps('speech')}*
> ┃✧ *${prefix}${toSmallCaps('teach')}*
╰─────────────────╯
╭───【🎮 Gᴀᴍᴇs】───✰
> ┃✧ *${prefix}${toSmallCaps('hack')}*
> ┃✧ *${prefix}${toSmallCaps('compliment')}*
> ┃✧ *${prefix}${toSmallCaps('dare')}*
> ┃✧ *${prefix}${toSmallCaps('eightball')}*
> ┃✧ *${prefix}${toSmallCaps('fact')}*
> ┃✧ *${prefix}${toSmallCaps('autoreply')}*
> ┃✧ *${prefix}${toSmallCaps('insult')}*
> ┃✧ *${prefix}${toSmallCaps('joke')}*
> ┃✧ *${prefix}${toSmallCaps('meme')}*
> ┃✧ *${prefix}${toSmallCaps('trivia')}*
> ┃✧ *${prefix}${toSmallCaps('truth')}*
╰─────────────────╯
╭───【🧰 Iɴꜰᴏ】───✰
> ┃✧ *${prefix}${toSmallCaps('Livetime')}*
> ┃✧ *${prefix}${toSmallCaps('time')}*
> ┃✧ *${prefix}${toSmallCaps('showDetails')}*
> ┃✧ *${prefix}${toSmallCaps('contact')}*
> ┃✧ *${prefix}${toSmallCaps('example')}*
> ┃✧ *${prefix}${toSmallCaps('rules')}*
> ┃✧ *${prefix}${toSmallCaps('help')}*
> ┃✧ *${prefix}${toSmallCaps('list')}*
> ┃✧ *${prefix}${toSmallCaps('info')}*
> ┃✧ *${prefix}${toSmallCaps('pair')}*
> ┃✧ *${prefix}${toSmallCaps('prefix')}*
> ┃✧ *${prefix}${toSmallCaps('rndmadd')}*
> ┃✧ *${prefix}${toSmallCaps('sendfile')}*
> ┃✧ *${prefix}${toSmallCaps('topmembers')}*
> ┃✧ *${prefix}${toSmallCaps('translate')}*
> ┃✧ *${prefix}${toSmallCaps('uid')}*
> ┃✧ *${prefix}${toSmallCaps('wpcheck')}*
╰─────────────────╯
╭───【🔥 Gʀᴏᴜᴘ Oᴡɴᴇʀ】───✰
> ┃✧ *${prefix}${toSmallCaps('Close')}*
> ┃✧ *${prefix}${toSmallCaps('Open')}*
> ┃✧ *${prefix}${toSmallCaps('creategroup')}*
> ┃✧ *${prefix}${toSmallCaps('group')}*
> ┃✧ *${prefix}${toSmallCaps('mute')}*
> ┃✧ *${prefix}${toSmallCaps('namajauto')}*
> ┃✧ *${prefix}${toSmallCaps('leavegroup')}*
> ┃✧ *${prefix}${toSmallCaps('tag')}*
> ┃✧ *${prefix}${toSmallCaps('tagall')}*
> ┃✧ *${prefix}${toSmallCaps('unmute')}*
╰─────────────────╯
╭───【🖌️ 𝚃𝚎𝚡𝚝 𝚃𝚘 𝙸𝚖𝚊𝚐𝚎】───✰
> ┃✧ *${prefix}${toSmallCaps('1917')}*
> ┃✧ *${prefix}${toSmallCaps('arena')}*
> ┃✧ *${prefix}${toSmallCaps('blackpink')}*
> ┃✧ *${prefix}${toSmallCaps('devil')}*
> ┃✧ *${prefix}${toSmallCaps('fire')}*
> ┃✧ *${prefix}${toSmallCaps('glitch')}*
> ┃✧ *${prefix}${toSmallCaps('hacker')}*
> ┃✧ *${prefix}${toSmallCaps('neon')}*
> ┃✧ *${prefix}${toSmallCaps('purple')}*
> ┃✧ *${prefix}${toSmallCaps('snow')}*
> ┃✧ *${prefix}${toSmallCaps('thunder')}*
╰─────────────────╯
╭───【🖼️ Eᴅɪᴛ】───✰
> ┃✧ *${prefix}${toSmallCaps('emojimix')}*
╰─────────────────╯
╭───【🛠️ Tᴏᴏʟs】───✰
> ┃✧ *${prefix}${toSmallCaps('apk')}*
> ┃✧ *${prefix}${toSmallCaps('getlink')}*
> ┃✧ *${prefix}${toSmallCaps('img')}*
> ┃✧ *${prefix}${toSmallCaps('viewOnce')}*
> ┃✧ *${prefix}${toSmallCaps('😫')}*
> ┃✧ *${prefix}${toSmallCaps('weather')}*
╰─────────────────╯
╭───【🎨 Iᴍᴀɢᴇ】───✰
> ┃✧ *${prefix}${toSmallCaps('sticker')}*
> ┃✧ *${prefix}${toSmallCaps('couplepp')}*
> ┃✧ *${prefix}${toSmallCaps('imagine')}*
> ┃✧ *${prefix}${toSmallCaps('profilepic')}*
╰─────────────────╯
╭───【🏓 Pɪɴɢ】───✰
> ┃✧ *${prefix}${toSmallCaps('ping')}*
╰─────────────────╯
╭───【📹 Rᴀɴᴅᴏᴍ】───✰
> ┃✧ *${prefix}${toSmallCaps('random')}*
> ┃✧ *${prefix}${toSmallCaps('video')}*
> ┃✧ *${prefix}${toSmallCaps('video2')}*
╰─────────────────╯

*~_Mᴀᴅᴇ Wɪᴛʜ Lᴏᴠᴇ ╳--♡Tᴀɴᴠɪʀ♡_~*`;

    // ── Button (Join Channel) ──
    const buttons = [
      {
        name: "cta_url",
        buttonParamsJson: JSON.stringify({
          display_text: "Jᴏɪɴ Cʜᴀɴɴᴇʟ",
          url: channelUrl,
          merchant_url: channelUrl,
        }),
      },
    ];

    // ── Try sendButtons with image + footer + button ──
    if (sendButtons) {
      try {
        const imagePayload = (helpPicUrl && helpPicUrl.startsWith('http'))
          ? { url: helpPicUrl }
          : undefined;

        await sendButtons(
          api,
          threadId,
          {
            title: "",
            text: responseText,
            footer: footerText,
            image: imagePayload,
            buttons: buttons,
            contextInfo: messagePayload.contextInfo,
          },
          { quoted: gift }
        );
        return;
      } catch (err) {
        console.error("Menu sendButtons error:", err.message);
      }
    }

    // ── Fallback (no gifted-btns) ──
    try {
      const fallbackText = `${responseText}\n\n*${footerText}*\n> ${channelUrl}`;

      if (helpPicUrl && helpPicUrl.startsWith('http')) {
        await sock.sendMessage(threadId, {
          image: { url: helpPicUrl },
          caption: fallbackText,
          ...messagePayload
        }, { quoted: gift });
      } else {
        await sock.sendMessage(threadId, {
          text: fallbackText,
          ...messagePayload
        }, { quoted: gift });
      }
    } catch (err) {
      console.error("Menu image error:", err.message);
      await sock.sendMessage(threadId, {
        text: responseText,
        ...messagePayload
      }, { quoted: gift });
    }
  },
};