const axios = require('axios');

module.exports = {
  config: {
    name: 'googlesearch',
    aliases: ['gs', 'google', 'search'],
    permission: 0,
    prefix: true,
    description: 'Search Google and get results using the Google Search API.',
    categories: 'Utilities',
    usages: [`${global.config.PREFIX}googlesearch <search query>`],
    credit: 'Developed by Tanvir',
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId } = event;

    if (!args.length) {
      await sock.sendMessage(threadId, { text: '❌ Please provide a search query. Example: .googlesearch cats' });
      return;
    }

    const query = args.join(' ');
    const SEARCH_API = 'https://google-search.bjcoderx.workers.dev/';

    try {
      const { data } = await axios.get(SEARCH_API, {
        params: { q: query }
      });

      let result;
      if (typeof data === 'object' && data !== null) {
        // Try to extract search results or relevant fields
        result = data.result || data.response || data.results || JSON.stringify(data, null, 2);
      } else {
        result = String(data);
      }

      if (result) {
        // If the result is too long, truncate it to avoid message size limits
        const maxLength = 2000;
        if (result.length > maxLength) {
          result = result.substring(0, maxLength) + '\n\n... (truncated)';
        }
        await sock.sendMessage(threadId, { text: `🔍 Search results for "${query}":\n\n${result}` });
      } else {
        await sock.sendMessage(threadId, { text: '⚠️ No response received from the Google Search API. Please try again later.' });
      }
    } catch (error) {
      console.error('Error fetching search results:', error);
      await sock.sendMessage(threadId, { text: '❌ An error occurred while fetching search results. Please try again later.' });
    }
  },
};