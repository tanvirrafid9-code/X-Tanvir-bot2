module.exports = {
    config: {
      name: 'mute',
      aliases: ['m', 'ttt', 'vvvv'],
      permission: 3,
      prefix: 'both',
      categorie: 'Group Management',
      credit: 'Developed by Mohammad Nayan',
      description: 'Mute the group for a specified duration (in minutes) or permanently.',
      usages: [
        `${global.config.PREFIX}mute <duration_in_minutes> - Mutes for the given minutes.`,
        `${global.config.PREFIX}mute - Mutes the group permanently.`,
        `${global.config.PREFIX}close - Alias for mute.`,
        `${global.config.PREFIX}off - Alias for mute.`,
      ],
    },
  start: async ({ event, api }) => {
    const sock = api;
    const { threadId, senderId, args } = event;

    // Admin check (group admin + bot owner)
    const { isSenderAdmin, isBotAdmin } = await global.isAdmin(api, threadId, senderId);
    if (!isBotAdmin) {
      await sock.sendMessage(threadId, { text: 'Please make the bot an admin first.' });
      return;
    }

    const botAdmins = global.config.ADMIN_IDS || [];
    const isBotOwner = botAdmins.includes(senderId);
    if (!isSenderAdmin && !isBotOwner) {
      await sock.sendMessage(threadId, { text: 'Only group admins can use the mute command.' });
      return;
    }

    let durationInMinutes = null;
    if (args.length > 0) {
      durationInMinutes = parseFloat(args[0]);
      if (isNaN(durationInMinutes)) {
        await sock.sendMessage(threadId, { text: 'Please provide a valid duration in minutes.' });
        return;
      }
    }

    try {
      await api.groupSettingUpdate(threadId, 'announcement');

      if (durationInMinutes !== null) {
        await sock.sendMessage(threadId, { text: `The group has been muted for ${durationInMinutes} minutes.` });
        setTimeout(async () => {
          await api.groupSettingUpdate(threadId, 'not_announcement');
          await sock.sendMessage(threadId, { text: 'The group has been unmuted.' });
        }, durationInMinutes * 60 * 1000);
      } else {
        await sock.sendMessage(threadId, { text: 'The group has been muted permanently.' });
      }
    } catch (error) {
      console.error('Error muting/unmuting the group:', error);
      await sock.sendMessage(threadId, { text: 'An error occurred while muting/unmuting the group. Please try again.' });
    }
  }
};