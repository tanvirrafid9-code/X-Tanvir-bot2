// setbotinfo.js - per-user bot info text
const fs = require('fs');
const path = require('path');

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
        botName: global.config.botName || "TANVIR-MD",
        botOwner: phoneNumber,
        botPic: global.config.helpPic || "",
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
        name: "setbotinfo",
        aliases: ["setinfo", "botinfo"],
        prefix: true,
        permission: 0,
        description: "বটের ইনফো টেক্সট সেট করুন"
    },
    run: async (api, message, args) => {
        const sock = api;
        const from = message.key.remoteJid;
        const botNumber = api.user.id.split(':')[0];

        const newInfo = args.join(' ').trim();
        if (!newInfo) {
            return sock.sendMessage(from, {
                text: `⚠️ ইনফো লিখে দিন।\nEx:.setbotinfo ╭━━━〔🖤 PERSONAL INFO 🖤〕━━╮\n┃ Name: Tanvir\n┃ Address: Sylhet\n╰━━━〔THANK YOU〕━━━╯`
            });
        }
        if (newInfo.length > 1000) {
            return sock.sendMessage(from, { text: '❌ ইনফো সর্বোচ্চ 1000 অক্ষর হতে পারে।' });
        }

        const userConfig = loadUserConfig(botNumber);
        userConfig.botInfo = newInfo;
        saveUserConfig(botNumber, userConfig);

        await sock.sendMessage(from, { text: `✅ বট ইনফো আপডেট হয়েছে!\n\n${newInfo}` });
    }
};