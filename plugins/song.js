const fs = require("fs");
const path = require("path");
const axios = require("axios");
const Youtube = require("youtube-search-api");
const ffmpeg = require("fluent-ffmpeg");
const { spawnSync } = require("child_process");

// ─────────────────────────────────────────────
//  Robust FFmpeg detection (tests the binary,
//  not just its existence) — same approach as play.js
//  This is what was missing before, causing
//  "Failed to process the song." on hosts where
//  ffmpeg isn't on PATH.
// ─────────────────────────────────────────────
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

  // 1. ffmpeg-static package (recommended — no system install needed)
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
  console.log(`✅ [song] Using FFmpeg at: ${ffmpegPath}`);
} else {
  console.warn(
    "⚠️ [song] No working ffmpeg found; audio will be sent in its original downloaded format instead of failing."
  );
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
async function getTanvirAudioLink(videoId) {
  const data = await tanvirGet("ytmp3", { url: `https://youtu.be/${videoId}` });
  const audioLink =
    (data.links || []).find((l) => l.kind === "audio") ||
    (data.links && data.links[0]);
  if (!audioLink || !audioLink.url) {
    throw new Error("No audio link returned by Tanvir API.");
  }
  return { audioUrl: audioLink.url, title: data.title };
}

// ─────────────────────────────────────────────
//  KnightBot API (primary audio source)
// ─────────────────────────────────────────────
const KNIGHT_API = "https://knightbotapi.stream/api/download/ytaudio";
const KNIGHT_KEY = process.env.KNIGHT_API_KEY || "knight";

async function getKnightAudioLink(videoId) {
  const { data } = await axios.get(KNIGHT_API, {
    params: {
      apikey: KNIGHT_KEY,
      format: "128kbps",
      url: `https://youtu.be/${videoId}`,
    },
    timeout: 90000,
  });
  const result = data?.result;
  const audioUrl =
    typeof result === "string"
      ? result
      : result?.download || result?.downloadUrl || result?.download_url ||
        result?.url || result?.link;

  if (!data?.success || typeof audioUrl !== "string" || !audioUrl.startsWith("http")) {
    throw new Error(`KnightBot API: no audio link in ${JSON.stringify(data).slice(0, 500)}`);
  }
  return { audioUrl, title: result?.title };
}

// KnightBot first, Tanvir API as backup
async function getAudioLink(videoId) {
  try {
    return await getKnightAudioLink(videoId);
  } catch (e) {
    console.error("[KNIGHT API]", e.message);
    return getTanvirAudioLink(videoId);
  }
}

// Ensure cache directory exists
const cacheDir = path.join(__dirname, "cache");
if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });

// ─────────────────────────────────────────────
//  Helper: download a URL as stream → temp file
//  then re-encode to MP3 using fluent-ffmpeg.
//  If ffmpeg isn't available, fall back to the
//  raw downloaded file instead of throwing —
//  this is the "direct like play.js" fix.
// ─────────────────────────────────────────────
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
            // No ffmpeg available — just use the file as-is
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

// ─────────────────────────────────────────────
//  Carousel system
// ─────────────────────────────────────────────
const FOOTER = "Tᴀɴᴠɪʀ Bᴏᴛ";
const songInfo = new Map(); // videoId -> { title, duration }
const listenedSockets = new WeakSet();
const handledTaps = new Set();

const thumbOf = (videoId) => `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

// Works with whichever Baileys package the bot uses
async function loadBaileys() {
  for (const name of ["@whiskeysockets/baileys", "baileys", "@adiwajshing/baileys"]) {
    try {
      const mod = await import(name);
      return mod.generateWAMessageFromContent ? mod : mod.default;
    } catch {}
  }
  throw new Error("Baileys package not found");
}

async function sendSongCarousel(sock, jid, items, quoted) {
  const { prepareWAMessageMedia, generateWAMessageFromContent } = await loadBaileys();

  const cards = await Promise.all(
    items.map(async (item) => {
      const media = await prepareWAMessageMedia(
        { image: { url: thumbOf(item.id) } },
        { upload: sock.waUploadToServer }
      );
      return {
        header: { hasMediaAttachment: true, imageMessage: media.imageMessage },
        body: {
          text: `🎵 *${item.title}*\n⏱️ ${item.duration}   👁️ ${item.views}\n👤 ${item.channel}`,
        },
        footer: { text: FOOTER },
        nativeFlowMessage: {
          buttons: [
            {
              name: "quick_reply",
              buttonParamsJson: JSON.stringify({
                display_text: "▶️ PLAY",
                id: `play_${item.id}`,
              }),
            },
          ],
        },
      };
    })
  );

  const msg = generateWAMessageFromContent(
    jid,
    {
      viewOnceMessage: {
        message: {
          messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
          interactiveMessage: {
            body: { text: `🔍 Found ${items.length} results\nSwipe ➡️ and tap ▶️ PLAY` },
            footer: { text: FOOTER },
            carouselMessage: { cards, messageVersion: 1 },
          },
        },
      },
    },
    { userJid: sock.user.id, quoted }
  );

  await sock.relayMessage(jid, msg.message, {
    messageId: msg.key.id,
    additionalNodes: [
      {
        tag: "biz",
        attrs: {},
        content: [
          {
            tag: "interactive",
            attrs: { type: "native_flow", v: "1" },
            content: [{ tag: "native_flow", attrs: { v: "9", name: "mixed" } }],
          },
        ],
      },
    ],
  });
  return msg;
}

// Remove wrappers (ephemeral, viewOnce, sent-from-own-phone)
function unwrap(msg) {
  let m = msg;
  for (let i = 0; i < 5 && m; i++) {
    const inner =
      m.ephemeralMessage?.message ||
      m.viewOnceMessage?.message ||
      m.viewOnceMessageV2?.message ||
      m.deviceSentMessage?.message ||
      m.documentWithCaptionMessage?.message;
    if (!inner) break;
    m = inner;
  }
  return m || {};
}

// Returns "play_<videoId>" if the message is a PLAY button tap
function getTappedId(message) {
  const m = unwrap(message?.message);
  let id =
    m.templateButtonReplyMessage?.selectedId ||
    m.buttonsResponseMessage?.selectedButtonId;

  const params = m.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
  if (!id && params) {
    try {
      id = JSON.parse(params).id;
    } catch {}
  }
  return typeof id === "string" && id.startsWith("play_") ? id : null;
}

// Runs one tap only once (listener and handleReply may both see it)
async function playOnce(client, message, id) {
  if (handledTaps.has(message.key.id)) return;
  handledTaps.add(message.key.id);
  console.log(`▶️ [song] PLAY tapped: ${id}`);
  await playSong(client, message.key.remoteJid, message, id.slice(5));
}

// Listens for PLAY taps (registered once per socket)
function listenForPlay(sock, client) {
  if (!sock?.ev) {
    console.warn("⚠️ [song] sock.ev not found, PLAY listener not registered");
    return;
  }
  if (listenedSockets.has(sock)) return;
  listenedSockets.add(sock);
  console.log("✅ [song] PLAY listener registered");

  // No "notify" filter: taps from the bot's own number can arrive as "append"
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    for (const message of messages) {
      try {
        const t = message.messageTimestamp;
        const sentAt = t?.toNumber ? t.toNumber() : Number(t);
        if (sentAt && Date.now() / 1000 - sentAt > 120) continue; // old history

        const content = unwrap(message.message);
        const responseType = Object.keys(content).find((k) => /ResponseMessage|ReplyMessage/.test(k));
        if (responseType) console.log(`[song] button message: ${responseType} (${type})`);

        const id = getTappedId(message);
        if (id) await playOnce(client, message, id);
      } catch (err) {
        console.error("❌ [song] PLAY error:", err);
      }
    }
  });
}

// Download → thumbnail + title + footer → audio
async function playSong(client, threadId, message, videoId) {
  const react = async (text) => {
    try {
      await client.sendMessage(threadId, { react: { text, key: message.key } });
    } catch {}
  };
  const filePath = path.join(cacheDir, `song_${Date.now()}_${videoId}.mp3`);

  await react("🎧");
  try {
    const info = songInfo.get(videoId) || {};
    const { audioUrl, title: apiTitle } = await getAudioLink(videoId);
    const title = info.title || apiTitle || "audio";

    await downloadAndConvertToMp3(audioUrl, filePath);

    await client.sendMessage(
      threadId,
      {
        image: { url: thumbOf(videoId) },
        caption: `🎵 *Title:* ${title}\n⏱️ *Duration:* ${info.duration || "N/A"}\n\n${FOOTER}`,
      },
      { quoted: message }
    );

    await client.sendMessage(
      threadId,
      {
        audio: { url: filePath },
        mimetype: "audio/mpeg",
        fileName: `${title}.mp3`,
        ptt: false,
      },
      { quoted: message }
    );

    await react("✅");
  } catch (error) {
    console.error("❌ Error while processing song:", error);
    await client.sendMessage(
      threadId,
      { text: "❌ Failed to process the song. Please try again later." },
      { quoted: message }
    );
    await react("❌");
  } finally {
    fs.unlink(filePath, () => {});
  }
}

// ─────────────────────────────────────────────
//  Module export
// ─────────────────────────────────────────────
module.exports = {
  config: {
    name: "song",
    aliases: ["a"],
    permission: 0,
    prefix: true,
    description: "Search and download songs from YouTube (converted to MP3).",
    usage: ["song <keyword> - Search and download songs from YouTube."],
    categories: "Media",
    credit: "Developed by Mohammad Nayan | Carousel by X Tᴀɴᴠɪʀ",
  },

  // ───────────────────────────────────────────
  //  STEP 1 — keyword search → carousel message
  // ───────────────────────────────────────────
  start: async function ({ api, sock, event, args }) {
    // Carousel is sent with sock.relayMessage; other messages use api/sock
    const client = api || sock;
    const { threadId, senderId, message } = event;

    if (!args.length) {
      await client.sendMessage(
        threadId,
        { text: "⚠️ Please provide a keyword.\nExample: song <keyword>" },
        { quoted: message }
      );
      return;
    }

    const keyword = args.join(" ");

    // ── "Searching: <keyword>" reply, sent immediately ──
    await client.sendMessage(
      threadId,
      { text: `🔍 Searching: ${keyword}` },
      { quoted: message }
    );

    let items;
    try {
      items = await searchYT(keyword, 8);
    } catch (err) {
      console.error("❌ YouTube search error:", err);
      await client.sendMessage(
        threadId,
        { text: "❌ Could not search YouTube. Please try again later." },
        { quoted: message }
      );
      return;
    }

    if (!items.length) {
      await client.sendMessage(
        threadId,
        { text: `❌ No results found for "${keyword}".` },
        { quoted: message }
      );
      return;
    }

    // Build per-item data arrays (stored for handleReply fallback)
    const links = items.map((item) => item.id);
    const durations = items.map((item) => item.duration || "N/A");
    const titles = items.map((item) => item.title);
    items.forEach((item, i) =>
      songInfo.set(item.id, { title: titles[i], duration: durations[i] })
    );

    let sentMessage;
    try {
      listenForPlay(sock, client);
      sentMessage = await sendSongCarousel(sock, threadId, items, message);
    } catch (err) {
      // Graceful fallback: if the client does not support carousel yet,
      // fall back to the plain-text numbered list
      console.warn(
        "⚠️ Carousel not supported by this client version — falling back to text list:",
        err.message
      );
      const lines = items.map(
        (item, index) =>
          `${index + 1}. ${item.title} (${item.duration || "N/A"})`
      );
      const fallbackText = `🔍 Found ${items.length} results for "${keyword}":\n\n${lines.join(
        "\n"
      )}\n\nReply with a number (1–${items.length}) to download as MP3.`;

      sentMessage = await client.sendMessage(
        threadId,
        { text: fallbackText },
        { quoted: message }
      );
    }

    // Register reply handler so number replies are caught (text-list mode)
    global.client.handleReply.push({
      name: this.config.name,
      messageID: sentMessage.key.id,
      author: senderId,
      links,
      durations,
      titles,
    });
  },

  // ───────────────────────────────────────────
  //  STEP 2 — number reply (text-list fallback).
  //  PLAY button taps are handled by listenForPlay()
  // ───────────────────────────────────────────
  handleReply: async function ({ api, sock, event, handleReply }) {
    const { threadId, senderId, body, message } = event;
    const client = api || sock;

    // PLAY button tap (backup path if the listener missed it)
    const tapped = getTappedId(message) || (/^play_/.test(body || "") ? body : null);
    if (tapped) return playOnce(client, message, tapped);
    if (senderId !== handleReply.author) return;

    const { links } = handleReply;
    const num = parseInt(body, 10);

    if (isNaN(num) || num < 1 || num > links.length) {
      await client.sendMessage(threadId, {
        text: `❌ Invalid selection. Reply with a number between 1 and ${links.length}.`,
      });
      return;
    }

    await playSong(client, threadId, message, links[num - 1]);
  },
};
