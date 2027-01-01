module.exports = {
  event: 'demote',
  handle: async ({ api, event }) => {
    const demotedMembers = event.participants;
    console.log(event);
    const demoter = event.author || event.admin || event.actor || event.from;
    
    for (const member of demotedMembers) {
      // ✅ পরিবর্তন এখানে
      const memberId = typeof member === 'string' ? member : member.id;
      const demotedTag = `@${memberId.split('@')[0]}`;
      
      const demoterId = typeof demoter === 'string' ? demoter : demoter?.id;
      const demoterTag = demoterId ? `@${demoterId.split('@')[0]}` : '@unknown';
      
      await api.sendMessage(event.id, {
        text: `😂 ${demotedTag} has been demoted! By ${demoterTag}\n\n📉 Admin ➜ Member\n😬 Chair টা একটু ভারী হয়ে গেছিল নাকি?\n\n*☕ Chill কর, member হয়েও life enjoy করা যায় 😅*`,
        mentions: demoterId ? [memberId, demoterId] : [memberId]
      });
    }
  }
};