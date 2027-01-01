module.exports = {
  config: {
    name: 'hack',
    aliases: ['fakehack', 'prankhack'],
    permission: 0, // anyone can use it (fun command)
    prefix: true,
    categorie: 'Fun',
    credit: 'Converted from original hack.js',
    description: 'Simulate a fake hacking sequence (prank / fun)',
    usages: [
      `${global.config.PREFIX}hack <target>`,
      `${global.config.PREFIX}fakehack @user`,
      `${global.config.PREFIX}prankhack "some name"`
    ],
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId, message } = event;
    const target = args.length ? args.join(' ') : 'target';

    // Helper delay
    const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    // Helper to show progress bar
    const displayProgressBar = async (taskName, steps) => {
      const barLength = 20;
      for (let i = 1; i <= steps; i++) {
        const progress = Math.round((i / steps) * barLength);
        const bar = '█'.repeat(progress) + '░'.repeat(barLength - progress);
        await sock.sendMessage(threadId, {
          text: `*${taskName}:* [${bar}]`
        }, { quoted: message });
        await delay(1000);
      }
    };

    try {
      // Start sequence
      await sock.sendMessage(threadId, { text: '*💻 Initializing hack sequence...*' }, { quoted: message });
      await delay(1500);

      await sock.sendMessage(threadId, { text: '*🔌 Establishing secure connection to the server...*' }, { quoted: message });
      await delay(1500);

      await sock.sendMessage(threadId, { text: '*🛡 Bypassing firewalls and security protocols...*' }, { quoted: message });
      await displayProgressBar('Bypassing firewalls', 4);

      await sock.sendMessage(threadId, { text: '*🔐 Gaining access to encrypted database...*' }, { quoted: message });
      await delay(2000);

      await sock.sendMessage(threadId, { text: '*🔑 Cracking encryption keys...*' }, { quoted: message });
      await displayProgressBar('Cracking encryption', 6);

      await sock.sendMessage(threadId, { text: '*📥 Downloading sensitive data from server...*' }, { quoted: message });
      await displayProgressBar('Downloading files', 5);

      await sock.sendMessage(threadId, { text: '*🔒 Planting a backdoor for future access...*' }, { quoted: message });
      await delay(2500);

      await sock.sendMessage(threadId, { text: `*💥 Hack complete! 🎯 Target "${target}" successfully compromised.*` }, { quoted: message });
      await delay(1000);

      await sock.sendMessage(threadId, { text: '*🤖 Mission accomplished. Logging off...*' }, { quoted: message });
    } catch (error) {
      console.error('Error in hack sequence:', error);
      await sock.sendMessage(threadId, {
        text: '*⚠️ An error occurred during the hack sequence. Please try again later.*'
      }, { quoted: message });
    }
  }
};