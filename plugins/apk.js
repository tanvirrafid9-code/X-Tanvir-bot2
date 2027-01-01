const gplay = require('google-play-scraper');

module.exports = {
  config: {
    name: 'apk',
    aliases: ['apkdl', 'apkdownloader'],
    permission: 0,
    prefix: true,
    description: 'Get a download link for an APK file of the specified app.',
    categories: 'Utilities',
    usages: [`${global.config.PREFIX}apk <app name>`],
    credit: 'Developed by Tanvir',
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId } = event;

    if (!args.length) {
      await sock.sendMessage(threadId, { text: '❌ Please provide the app name. Example: .apk WhatsApp' });
      return;
    }

    const appName = args.join(' ');

    try {
      // Step 1: find the app on Google Play (official, public, no key needed)
      const results = await gplay.search({ term: appName, num: 1 });

      if (!results || results.length === 0) {
        await sock.sendMessage(threadId, { text: `❌ Could not find any app named "${appName}".` });
        return;
      }

      const found = results[0];
      const { appId, title, developer, icon, url: playUrl } = found;

      // Step 2: try to get a direct APK download link via apkpure-scraper
      let apkLink = null;
      try {
        const apkpureScrape = require('apkpure-scraper');
        const scrape = apkpureScrape.default || apkpureScrape;
        const apkData = await scrape(appId);
        apkLink = apkData?.downloadLink || null;
      } catch (scrapeErr) {
        console.error('apkpure-scraper failed:', scrapeErr.message);
        // apkLink stays null — we fall back to the Play Store link below
      }

      let caption = `📦 *${title}*\n👤 Developer: ${developer}\n🆔 Package: \`${appId}\`\n\n`;

      if (apkLink) {
        caption += `📥 *Direct APK link:*\n${apkLink}`;
      } else {
        caption += `⚠️ Direct APK link isn't available right now.\n🔗 *Google Play page:*\n${playUrl}`;
      }

      if (icon) {
        await sock.sendMessage(threadId, { image: { url: icon }, caption });
      } else {
        await sock.sendMessage(threadId, { text: caption });
      }
    } catch (error) {
      console.error('Error fetching APK:', error);
      await sock.sendMessage(threadId, { text: '❌ An error occurred while searching for the app. Please try again later.' });
    }
  },
};
