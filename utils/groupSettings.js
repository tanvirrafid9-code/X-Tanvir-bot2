const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, '..', 'group_settings.json');

function load() {
    if (!fs.existsSync(dbPath)) {
        const defaultData = {
            defaultWelcome: `━━━━━━━━━━━━━━━━━━
🎉✨ Wᴇʟᴄᴏᴍᴇ To Oᴜʀ {groupName}
━━━━━━━━━━━━━━━━━━
👤 Member: {mention}
👥 Total Members: {totalMembers}
💫 "A new star has joined our galaxy 🌌"
Sᴛᴀʏ active, Respect everyone & shine bright! 🌟`,
            defaultGoodbye: `🫂⃝⃪⃔⃕  {mention}⁩ 💔✨
*𓂋⃝⃟⃟⃝⃪⃔ Leaving with love...*  {groupName}
                 *❛❛ Goodbyes are hard when someone mattered ❜❜*
*And you truly mattered here — to the conversations, to the vibe, and to the little warmth this group carried 🌷*
*We hope life treats you kindly and gives you more smiles than tears ahead 🌙*
            *Thank you for being part of this beautiful corner of memories 🌸*
                       *Farewell and be happy always 🫶*
*Members:> {totalMember} 🫵🎀*`,
            groups: {}
        };
        fs.writeFileSync(dbPath, JSON.stringify(defaultData, null, 2));
        return defaultData;
    }
    return JSON.parse(fs.readFileSync(dbPath, 'utf8'));
}

function save(data) {
    fs.writeFileSync(dbPath, JSON.stringify(data, null, 2));
}

function getWelcome(groupId) {
    const data = load();
    return data.groups[groupId]?.welcome || data.defaultWelcome;
}

function getGoodbye(groupId) {
    const data = load();
    return data.groups[groupId]?.goodbye || data.defaultGoodbye;
}

function setWelcome(groupId, msg) {
    const data = load();
    if (!data.groups[groupId]) data.groups[groupId] = {};
    data.groups[groupId].welcome = msg;
    save(data);
}

function setGoodbye(groupId, msg) {
    const data = load();
    if (!data.groups[groupId]) data.groups[groupId] = {};
    data.groups[groupId].goodbye = msg;
    save(data);
}

function resetWelcome(groupId) {
    const data = load();
    if (data.groups[groupId]) delete data.groups[groupId].welcome;
    save(data);
}

function resetGoodbye(groupId) {
    const data = load();
    if (data.groups[groupId]) delete data.groups[groupId].goodbye;
    save(data);
}

module.exports = {
    getWelcome,
    getGoodbye,
    setWelcome,
    setGoodbye,
    resetWelcome,
    resetGoodbye
};