const fs = require('fs');
const axios = require('axios');
const path = require('path');
const Youtube = require('youtube-search-api');

// ─────────────────────────────────────────────
//  Tanvir Media Downloader API
//  Dashboard: https://tanvir-media-downloader-no1.vercel.app/api-dashboard
// ─────────────────────────────────────────────
const TANVIR_API =
  process.env.TANVIR_API_BASE ||
  'https://tanvir-media-downloader-no1.vercel.app';

async function tanvirGet(endpoint, params) {
  const { data } = await axios.get(`${TANVIR_API}/api/${endpoint}`, {
    params,
    timeout: 90000,
    headers: { 'user-agent': 'Mozilla/5.0 (WhatsApp-Bot)' },
  });
  if (!data || data.status !== 'success') {
    throw new Error((data && data.message) || 'Tanvir API failed');
  }
  return data;
}

// Search YouTube: Tanvir API first, youtube-search-api as fallback.
// Returns items as { id, title, duration }
async function searchYT(keyword, limit = 6) {
  try {
    const data = await tanvirGet('ytsearch', { query: keyword, limit });
    const list = (data.results || []).filter((v) => v.videoId);
    if (list.length) {
      return list.slice(0, limit).map((v) => ({
        id: v.videoId,
        title: v.title,
        duration: v.duration || 'N/A',
      }));
    }
  } catch (e) {
    console.error('[TANVIR SEARCH]', (e && e.message) || e);
  }

  const results = await Youtube.GetListByKeyword(keyword, false, limit);
  return (results.items || []).slice(0, limit).map((item) => ({
    id: item.id,
    title: item.title,
    duration: item.length && item.length.simpleText ? item.length.simpleText : 'N/A',
  }));
}

// Make sure cache directory exists
const cacheDir = path.join(__dirname, 'cache');
if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });

// ছোট ক্যাপিটাল ফন্টে কনভার্ট করার ফাংশন (শুধু কিছু অক্ষর)
function toSmallCaps(str) {
  const map = {
    'A': 'A', 'B': 'B', 'C': 'C', 'D': 'ᗪ', 'E': 'E', 'F': 'F', 'G': 'G', 'H': 'H',
    'I': 'I', 'J': 'J', 'K': 'K', 'L': 'L', 'M': 'M', 'N': 'N', 'O': 'O', 'P': 'P',
    'Q': 'Q', 'R': 'ᖇ', 'S': 'S', 'T': 'T', 'U': 'U', 'V': 'V', 'W': 'W', 'X': 'X',
    'Y': 'Y', 'Z': 'Z',
    'a': 'ᴀ', 'b': 'ʙ', 'c': 'ᴄ', 'd': 'ᴅ', 'e': 'ᴇ', 'f': 'ғ', 'g': 'ɢ', 'h': 'ʜ',
    'i': 'ɪ', 'j': 'ᴊ', 'k': 'ᴋ', 'l': 'ʟ', 'm': 'ᴍ', 'n': 'ɴ', 'o': 'ᴏ', 'p': 'ᴘ',
    'q': 'ǫ', 'r': 'ʀ', 's': 's', 't': 'ᴛ', 'u': 'ᴜ', 'v': 'ᴠ', 'w': 'ᴡ', 'x': 'x',
    'y': 'ʏ', 'z': 'ᴢ'
  };
  return str.split('').map(ch => map[ch] || ch).join('');
}

async function downloadMusicFromYoutube(link, filePath, title) {
  if (!link) throw new Error('Link Not Found');
  const timestart = Date.now();

  try {
    // Tanvir Media Downloader API (ytmp4)
    const data = await tanvirGet('ytmp4', { url: link });
    const videoLink =
      (data.links || []).find((l) => l.kind === 'video') ||
      (data.links && data.links[0]);
    if (!videoLink || !videoLink.url) {
      throw new Error('No video link returned by Tanvir API.');
    }
    const videoUrl = videoLink.url;

    return new Promise((resolve, reject) => {
      axios({
        method: 'get',
        url: videoUrl,
        responseType: 'stream',
        timeout: 180000,
        headers: { 'user-agent': 'Mozilla/5.0' },
      })
        .then((response) => {
          const writer = fs.createWriteStream(filePath);
          response.data
            .pipe(writer)
            .on('finish', () => {
              resolve({
                title: title || data.title || 'video',
                timestart,
              });
            })
            .on('error', reject);
        })
        .catch(reject);
    });
  } catch (error) {
    throw error;
  }
}

module.exports = {
  config: {
    name: 'video',
    aliases: ['v'],
    permission: 0,
    prefix: true,
    description: 'Search and download video from YouTube.',
    usage: ['video <keyword> - Search and download videos from YouTube.'],
    categories: 'video',
    credit: 'Developed by Mohammad Nayan',
  },

  start: async function ({ api, event, args }) {
    const sock = api;
    const { threadId, senderId, react } = event;

    // 🔍 রিয়েক্ট দেওয়া হবে কমান্ড পেলে
    if (react && typeof react === 'function') {
      await react('🔍').catch(() => {});
    }

    if (!args.length) {
      await sock.sendMessage(threadId, { text: '» উফফ আবাল কি ভিডিও দেখতে চাস তার ২/১ লাইন তো লেখবি নাকি 🥵\nExample: video <keyword>' });
      return;
    }
    const keyword = args.join(' ');

    let items;
    try {
      items = await searchYT(keyword, 6);
    } catch (err) {
      console.error('❌ YouTube search error:', err);
      await sock.sendMessage(threadId, { text: '❌ Could not search YouTube. Please try again later.' });
      return;
    }
    if (!items.length) {
      await sock.sendMessage(threadId, { text: `❌ No results found for "${keyword}".` });
      return;
    }

    const links = items.map((item) => item.id);
    const videoTitles = items.map((item) => item.title);
    const titles = items.map((item, index) => `${index + 1}. ${item.title} (${item.duration})`);

    const message = `🔎 Found ${links.length} results for "${keyword}":\n\n${titles.join('\n')}\n\nReply with a number (1-${links.length}) to download.`;

    const sentMessage = await sock.sendMessage(event.threadId, { text: message });

    global.client.handleReply.push({
      name: this.config.name,
      messageID: sentMessage.key.id,
      author: event.senderId,
      links,
      videoTitles,
    });
  },

  handleReply: async function ({ api, event, handleReply }) {
    const sock = api;
    if (event.senderId !== handleReply.author) return;
    const { threadId, senderId, body, react } = event;
    const { links, videoTitles, messageID } = handleReply;

    // ইউজারের সিলেক্ট করা মেসেজে ⏳ রিয়েক্ট
    if (react && typeof react === 'function') {
      await react('⏳').catch(() => {});
    }

    const selectedIndex = parseInt(body, 10) - 1;
    if (isNaN(selectedIndex) || selectedIndex < 0 || selectedIndex >= links.length) {
      await sock.sendMessage(threadId, { text: '❌ Invalid selection. Reply with a number between 1 and ' + links.length + '.' });
      return;
    }
    await sock.sendMessage(threadId, { delete: { remoteJid: threadId, fromMe: false, id: messageID, participant: senderId } });

    const selectedLink = `https://youtu.be/${links[selectedIndex]}`;
    const filePath = path.join(cacheDir, `video_${Date.now()}.mp4`);
    const downloadMsg = await sock.sendMessage(threadId, { text: '🎧 Downloading your video...' });

    try {
      const result = await downloadMusicFromYoutube(selectedLink, filePath, videoTitles && videoTitles[selectedIndex]);

      await sock.sendMessage(threadId, { delete: { remoteJid: threadId, fromMe: false, id: downloadMsg.key.id, participant: senderId } });

      // ক্যাপশন ফন্ট স্টাইল পরিবর্তন করা হয়েছে
      const formattedTitle = toSmallCaps(result.title);
      const caption = `🎵 Tɪᴛʟᴇ: ${formattedTitle}\n⏱️ Pʀᴏᴄᴇssɪɴɢ Tɪᴍᴇ: ${Math.floor((Date.now() - result.timestart) / 1000)} sᴇᴄᴏɴᴅs.`;

      await sock.sendMessage(threadId, {
        video: { url: filePath },
        caption: caption,
      });

      // ডাউনলোড শেষে 📺 রিয়েক্ট (অপশনাল: ইউজারের সিলেক্ট মেসেজের রিয়েক্ট বদলানো যায়, কিন্তু করা যাক না)
      // যদি ইউজারের শেষ মেসেজে রিয়েক্ট বদলাতে চান, তাহলে নিচের লাইনগুলি আনকমেন্ট করুন
      // if (react && typeof react === 'function') {
      //   await react('📺').catch(() => {});
      // }

      fs.unlink(filePath, (err) => {
        if (err) console.error(`Failed to delete file: ${filePath}`);
      });
    } catch (error) {
      console.error('Error during song download:', error);
      await sock.sendMessage(threadId, { text: '❌ Failed to download the song. Please try again later.' });
    }
  },
};