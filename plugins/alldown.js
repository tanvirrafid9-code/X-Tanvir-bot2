// alldown.js (silent version)
const axios = require("axios");
const fs = require("fs");
const path = require("path");

// Helper: get bot name from userConfig
function getBotName(api) {
    try {
        const botNumber = api.user.id.split(':')[0];
        if (botNumber && botNumber !== "unknown") {
            const configPath = path.join(process.cwd(), 'auth_clones', botNumber, 'userConfig.json');
            if (fs.existsSync(configPath)) {
                const userConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
                if (userConfig && userConfig.botName) return userConfig.botName;
            }
        }
    } catch (e) {}
    return "TANVIR"; // fallback
}

/**
 * Format video details with stylish caption
 * @param {string} rawTitle - Original title containing text and hashtags
 * @param {string} botName - Bot name from userConfig
 * @returns {string} Formatted caption
 */
function formatCaption(rawTitle, botName) {
    // Extract hashtags (#word) from title
    const hashtagRegex = /#\w+/g;
    const hashtags = (rawTitle.match(hashtagRegex) || []);
    // Remove hashtags from main title text
    let mainTitle = rawTitle.replace(hashtagRegex, '').trim();
    // Clean up multiple spaces
    mainTitle = mainTitle.replace(/\s+/g, ' ');

    // Build hashtag lines
    let hashtagLines = '';
    if (hashtags.length > 0) {
        hashtagLines = hashtags.map(tag => `┃ ${tag}`).join('\n');
    } else {
        hashtagLines = '┃ No hashtags found';
    }

    return `╭━━━【 ${botName}-ᴅᴏᴡɴʟᴏᴅᴇʀ-ʙᴏᴛ 】━━━┈⊷
     _*╭ᴠɪᴅᴇᴏ ᴅᴇᴛᴀɪʟꜱ:*_
┃ _*╭ᴛɪᴛʟᴇ:*_ ${mainTitle}
*╭ʜᴀꜱᴛᴀɢ:* 🩷 
${hashtagLines}
╰━━━━━━━━━━━━━━━━┈⊷
> *_Pᴏᴡᴇʀᴇᴅ ʙʏ ${botName}_*`;
}

module.exports = {
  config: {
    name: "alldown",
    aliases: ["vd"],
    permission: 0,
    prefix: true,
    description: "Download video from a given URL and send the video file.",
    categorie: "Media",
    usages: ["<URL> - Download the video from the provided URL and send it."],
  },

  event: async ({ event, api, body }) => {
    const sock = api;
    const { threadId } = event;

    if (!body || !body.startsWith("https")) return;

    const url = body.trim();

    try {
      const data = await axios.get(`https://nayan-video-downloader.vercel.app/alldown?url=${url}`);
      if (!data.data || !data.data.data) return;

      const videoDetails = data.data.data;
      const lowQualityVideo = videoDetails.low;
      const videoFileName = path.join(__dirname, `temp_video_${Date.now()}.mp4`);

      const videoStream = await axios({
        url: lowQualityVideo,
        method: "GET",
        responseType: "stream",
      });

      const writer = fs.createWriteStream(videoFileName);
      videoStream.data.pipe(writer);

      writer.on("finish", async () => {
        try {
          const botName = getBotName(api);
          const caption = formatCaption(videoDetails.title, botName);
          await sock.sendMessage(threadId, {
            video: { stream: fs.createReadStream(videoFileName) },
            caption: caption,
          });
        } catch (sendError) {
          console.error("Error sending video:", sendError);
        } finally {
          fs.unlink(videoFileName, () => {});
        }
      });

      writer.on("error", (error) => {
        console.error("Error writing video file:", error);
        fs.unlink(videoFileName, () => {});
      });
    } catch (error) {
      console.error("Error fetching video details:", error);
    }
  },

  start: async ({ event, args, api }) => {
    const sock = api;
    const { threadId } = event;

    if (!args[0] || !args[0].startsWith("http")) return;

    const url = args[0];

    try {
      const data = await axios.get(`https://nayan-video-downloader.vercel.app/alldown?url=${url}`);
      if (!data.data || !data.data.data) return;

      const videoDetails = data.data.data;
      const lowQualityVideo = videoDetails.low;
      const videoFileName = path.join(__dirname, `temp_video_${Date.now()}.mp4`);

      const videoStream = await axios({
        url: lowQualityVideo,
        method: "GET",
        responseType: "stream",
      });

      const writer = fs.createWriteStream(videoFileName);
      videoStream.data.pipe(writer);

      writer.on("finish", async () => {
        try {
          const botName = getBotName(api);
          const caption = formatCaption(videoDetails.title, botName);
          await sock.sendMessage(threadId, {
            video: { stream: fs.createReadStream(videoFileName) },
            caption: caption,
          });
        } catch (sendError) {
          console.error("Error sending video:", sendError);
        } finally {
          fs.unlink(videoFileName, () => {});
        }
      });

      writer.on("error", (error) => {
        console.error("Error writing video file:", error);
        fs.unlink(videoFileName, () => {});
      });
    } catch (error) {
      console.error("Error fetching video details:", error);
    }
  },
};