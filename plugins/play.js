const fs = require("fs");
const path = require("path");
const axios = require("axios");
const Youtube = require("youtube-search-api");
const ffmpeg = require("fluent-ffmpeg");
const { spawnSync } = require("child_process");

// ── Status Forward Contact (copied from mode.js) ──
const contacts = [
  { phone: "8801897025616", name: "ᴊᴀᴋɪʏᴀ-ᴀᴩᴜ ⸙" },
  { phone: "8801812311868", name: "ᴊᴀᴋɪʏᴀ-ᴀᴩᴜ ⸙" },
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
// ─────────────────────────────────────────────────────────

// --------------------------------------------------------------
// Robust FFmpeg detection (tests the binary, not just existence)
// --------------------------------------------------------------
let ffmpegPath = null;

function testFfmpeg(binaryPath) {
  if (!binaryPath) return false;
  try {
    const result = spawnSync(binaryPath, ["-version"], {
      stdio: "ignore",
      timeout: 3000,
    });
    return result.status === 0;
  } catch {
    return false;
  }
}

function findFfmpegPath() {
  const candidates = [];

  // 1. ffmpeg-static package
  try {
    const staticPath = require("ffmpeg-static");
    if (staticPath && fs.existsSync(staticPath) && fs.statSync(staticPath).isFile()) {
      candidates.push(staticPath);
    }
  } catch {}

  // 2. Environment variable and common system locations
  candidates.push(
    process.env.FFMPEG_PATH,
    "/usr/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    "/opt/homebrew/bin/ffmpeg"
  );

  for (const p of candidates) {
    if (!p) continue;
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile() && testFfmpeg(p)) {
        return p;
      }
    } catch {}
  }
  return null;
}

ffmpegPath = findFfmpegPath();
if (ffmpegPath) {
  ffmpeg.setFfmpegPath(ffmpegPath);
  console.log(`✅ Using FFmpeg at: ${ffmpegPath}`);
} else {
  console.warn("⚠️ No working ffmpeg found; audio conversion will be skipped. (Files will be sent as downloaded)");
}

// ─────────────────────────────────────────────
//  Tanvir Media Downloader API
//  Dashboard: https://tanvir-media-downloader-no1.vercel.app/api-dashboard
// ─────────────────────────────────────────────
const TANVIR_API =
  process.env.TANVIR_API_BASE ||
  "https://tanvir-media-downloader-no1.vercel.app";

async function tanvirGet(endpoint, params) {
  const { data } = await axios.get(`${TANVIR_API}/api/${endpoint}`, {
    params,
    timeout: 90000,
    headers: { "user-agent": "Mozilla/5.0 (WhatsApp-Bot)" },
  });
  if (!data || data.status !== "success") {
    throw new Error((data && data.message) || "Tanvir API failed");
  }
  return data;
}

// Search YouTube: Tanvir API first, youtube-search-api as fallback.
// Always returns items in one normalized shape:
// { id, title, duration, views, channel }
async function searchYT(keyword, limit = 8) {
  try {
    const data = await tanvirGet("ytsearch", { query: keyword, limit });
    const list = (data.results || []).filter((v) => v.videoId);
    if (list.length) {
      return list.slice(0, limit).map((v) => ({
        id: v.videoId,
        title: v.title,
        duration: v.duration || "N/A",
        views: v.views || "N/A",
        channel: v.channel || "Unknown",
      }));
    }
  } catch (e) {
    console.error("[TANVIR SEARCH]", (e && e.message) || e);
  }

  const results = await Youtube.GetListByKeyword(keyword, false, limit);
  return (results.items || []).slice(0, limit).map((item) => ({
    id: item.id,
    title: item.title,
    duration:
      item.length && item.length.simpleText ? item.length.simpleText : "N/A",
    views: item.viewCount && item.viewCount.text ? item.viewCount.text : "N/A",
    channel:
      item.channelTitle || (item.channel && item.channel.name) || "Unknown",
  }));
}

// Get direct audio link from Tanvir API (ytmp3)
async function getAudioLink(videoId) {
  const data = await tanvirGet("ytmp3", { url: `https://youtu.be/${videoId}` });
  const audioLink =
    (data.links || []).find((l) => l.kind === "audio") ||
    (data.links && data.links[0]);
  if (!audioLink || !audioLink.url) {
    throw new Error("No audio link returned by Tanvir API.");
  }
  return { audioUrl: audioLink.url, title: data.title };
}

// --------------------------------------------------------------
// Ensure cache directory exists
// --------------------------------------------------------------
const cacheDir = path.join(__dirname, "cache");
if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });

// --------------------------------------------------------------
// Download & optionally convert to MP3
// --------------------------------------------------------------
async function downloadAndConvertToMp3(url, filePath) {
  return new Promise((resolve, reject) => {
    const tempFile = filePath.replace(".mp3", ".tmp");

    axios({
      method: "get",
      url,
      responseType: "stream",
      timeout: 180000,
      headers: { "user-agent": "Mozilla/5.0" },
    })
      .then((response) => {
        const writer = fs.createWriteStream(tempFile);
        response.data.pipe(writer);

        writer.on("finish", () => {
          if (!ffmpegPath) {
            // No ffmpeg: just rename the file (keep original format)
            fs.rename(tempFile, filePath, (err) => {
              if (err) {
                try { fs.unlinkSync(tempFile); } catch {}
                reject(err);
              } else {
                resolve(filePath);
              }
            });
            return;
          }

          // Convert to MP3 using ffmpeg
          ffmpeg(tempFile)
            .toFormat("mp3")
            .on("end", () => {
              try { fs.unlinkSync(tempFile); } catch {}
              resolve(filePath);
            })
            .on("error", (err) => {
              try { fs.unlinkSync(tempFile); } catch {}
              reject(err);
            })
            .save(filePath);
        });

        writer.on("error", (err) => {
          try { fs.unlinkSync(tempFile); } catch {}
          reject(err);
        });
      })
      .catch((err) => {
        try { fs.unlinkSync(tempFile); } catch {}
        reject(err);
      });
  });
}

// --------------------------------------------------------------
// Command export
// --------------------------------------------------------------
module.exports = {
  config: {
    name: "play",
    aliases: [],
    permission: 0,
    prefix: true,
    description: "Play a song directly from YouTube (first search result).",
    usage: "play",
    categories: "Media",
    credit: "Developed by Mohammad Tanvir",
  },
  start: async function ({ api, event, args }) {
    const sock = api;
    const { threadId, senderId, message } = event;
    const keyword = args.join(" ");

    if (!keyword) {
      await sock.sendMessage(threadId, {
        text: `⚠️ Please provide a song name. Example: ${global.config.PREFIX}play ghum odd`,
      }, { quoted: message });
      return;
    }

    try {
      await event.react('⏳');

      const items = await searchYT(keyword, 1);
      if (!items.length) {
        await event.react('❌');
        await sock.sendMessage(threadId, {
          text: "❌ No results found on YouTube.",
        }, { quoted: message });
        return;
      }

      const videoId = items[0].id;
      const title = items[0].title;

      let duration = "";
      if (items[0].duration && items[0].duration !== "N/A") {
        duration = ` (Duration: ${items[0].duration})`;
      }

      await sock.sendMessage(
        threadId,
        {
          text: `ꜱᴇᴀʀᴄʜɪɴɢ ʙʏ *X-ᴊᴀᴋɪʏᴀ -ʙᴏᴛ*\n> 🎧 ${title}${duration}`,
          contextInfo: {
            forwardingScore: 999,
            isForwarded: false,
          },
        },
        { quoted: gift }
      );

      // Tanvir Media Downloader API (ytmp3)
      const { audioUrl } = await getAudioLink(videoId);

      const filePath = path.join(__dirname, `cache/play_${Date.now()}.mp3`);

      await downloadAndConvertToMp3(audioUrl, filePath);

      await sock.sendMessage(
        threadId,
        {
          audio: { url: filePath },
          mimetype: "audio/mpeg",
          fileName: `${title}.mp3`,
          ptt: false,
        },
        { quoted: message }
      );

      await event.react('✅');

      // Clean up audio file
      fs.unlink(filePath, (err) => {
        if (err) console.error("❌ Failed to delete file:", err);
      });
    } catch (error) {
      console.error("❌ Error in /play:", error);
      await event.react('❌');
      await sock.sendMessage(threadId, {
        text: "❌ Failed to play the song. Try again later.",
      });
    }
  },
};
