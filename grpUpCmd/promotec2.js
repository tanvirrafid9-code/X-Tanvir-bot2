module.exports = {
  event: 'promote',
  handle: async ({ api, event }) => {
    const promotedMembers = event.participants;
    
    let groupName = event.id;
    try {
      const groupInfo = await api.groupMetadata(event.id);
      groupName = groupInfo.subject;
    } catch (_) {}

    const promoterId = event.author || event.from || "Admin";
    const promoterTag = `@${promoterId.split('@')[0]}`;
    
    const bot = api.user;
    const botName = bot?.name || 'TANVIR-MD';
    const botId = bot?.id || 'unknown@s.whatsapp.net';
    const botTag = `@${botId.split('@')[0]}`;
    
    const spinnerFrames = ['◜', '◠', '◝', '◞', '◡', '◟'];

    for (const member of promotedMembers) {
      const memberId = typeof member === 'string' ? member : member.id;
      const promotedTag = `@${memberId.split('@')[0]}`;
      
      // ✅ Removed the trailing botTag in parentheses
      const finalMsg = `╭─〔 *🎉 Admin Event* 〕
├─ ${promoterTag} promoted ${promotedTag}
├─ Group: ${groupName}
╰─➤ Powered by ${botName}`;

      const sentMsg = await api.sendMessage(event.id, {
        text: `*Admin Event...* ${spinnerFrames[0]}`,
        mentions: [promoterId, memberId, botId]
      });
      const msgKey = sentMsg.key;

      for (const frame of spinnerFrames) {
        await delay(400);
        await api.sendMessage(event.id, {
          text: `*Admin Event...* ${frame}`,
          edit: msgKey,
          mentions: [promoterId, memberId, botId]
        });
      }

      await delay(400);
      await api.sendMessage(event.id, {
        text: finalMsg,
        edit: msgKey,
        mentions: [promoterId, memberId, botId]
      });
    }
  }
};

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}