// setbotinfopic.js - per-user bot info picture
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');

function loadUserConfig(phoneNumber) {
    const configPath = path.join(process.cwd(), 'auth_clones', phoneNumber, 'userConfig.json');
    if (fs.existsSync(configPath)) {
        try {
            return JSON.parse(fs.readFileSync(configPath, 'utf8'));
        } catch (e) {
            console.error(`Config parse error for ${phoneNumber}:`, e.message);
        }
    }
    return {
        botNumber: phoneNumber,
        botName: global.config?.botName || "TANVIR-MD",
        botOwner: phoneNumber,
        botPic: global.config?.helpPic || "",
        botInfo: "I am a WhatsApp bot",
        botInfoPic: ""
    };
}

function saveUserConfig(phoneNumber, config) {
    const configPath = path.join(process.cwd(), 'auth_clones', phoneNumber, 'userConfig.json');
    const dir = path.dirname(configPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
}

module.exports = {
    config: {
        name: "setbotinfopic",
        aliases: ["setinfopic", "botinfopic"],
        prefix: true,
        description: "বটের ইনফো ছবি সেট করুন"
    },
    run: async (api, message, args) => {
        const sock = api;
        const from = message.key.remoteJid;
        const botNumber = api.user.id.split(':')[0];

        let imgbbKey = null;
        try {
            const configPath = path.join(process.cwd(), 'config.json');
            const configData = JSON.parse(fs.readFileSync(configPath, 'utf8'));
            imgbbKey = configData.imgbbKey;
            if (!imgbbKey) throw new Error('imgbbKey খালি');
        } catch (err) {
            return sock.sendMessage(from, { text: `❌ config.json এ imgbbKey দিন` });
        }

        const quotedMsg = message.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        let imageMsg = null;
        let targetMessage = null;

        if (quotedMsg?.imageMessage) {
            imageMsg = quotedMsg.imageMessage;
            targetMessage = { key: message.key, message: { imageMessage: imageMsg } };
        } else if (message.message?.imageMessage) {
            imageMsg = message.message.imageMessage;
            targetMessage = message;
        }

        if (!imageMsg ||!targetMessage) {
            return sock.sendMessage(from, { text: '⚠️ একটি ছবির রিপ্লাই দিয়ে `.setbotinfopic` লিখুন।' });
        }

        let buffer;
        try {
            await sock.sendMessage(from, { text: '⏳ ছবি ডাউনলোড হচ্ছে...' });
            buffer = await downloadMediaMessage(targetMessage, 'buffer', {}, {
                logger: console,
                reuploadRequest: api.updateMediaMessage
            });
            if (!buffer || buffer.length === 0) throw new Error('Empty buffer');
        } catch (err) {
            return sock.sendMessage(from, { text: `❌ ডাউনলোড ব্যর্থ: ${err.message}` });
        }

        const form = new FormData();
        form.append('image', buffer.toString('base64'));

        try {
            const { data } = await axios.post(`https://api.imgbb.com/1/upload?key=${imgbbKey}`, form, {
                headers: {...form.getHeaders() },
                timeout: 60000
            });

            if (data.success) {
                const imageUrl = data.data.url;
                const userConfig = loadUserConfig(botNumber);
                userConfig.botInfoPic = imageUrl;
                saveUserConfig(botNumber, userConfig);

                await sock.sendMessage(from, {
                    text: `✅ বট ইনফো ছবি আপডেট!\nURL: ${imageUrl}`
                });
            } else {
                throw new Error(data.error?.message || 'Upload failed');
            }
        } catch (err) {
            await sock.sendMessage(from, { text: `❌ আপলোড ফেইল: ${err.message}` });
        }
    }
};