const axios = require('axios');

module.exports = {
  config: {
    name: 'chatgpt',
    aliases: ['gpt', 'ai'],
    permission: 0,
    prefix: true,
    description: 'Interact with the ChatGPT API using a prompt.',
    categories: 'AI',
    usages: [`${global.config.PREFIX}chatgpt <your prompt>`],
    credit: 'Developed by Mohammad Tanvir',
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId, getLink, message } = event;

    if (!args.length) {
      await sock.sendMessage(threadId, { text: 'Please provide a prompt to interact with the ChatGPT API.' });
      return;
    }

    const prompt = args.join(' ');

    try {
      // Using the provided GPT API endpoint with GET request
      const url = `https://r-bots-free-apis.co08.art/api/v1/api/gptlogic?q=${encodeURIComponent(prompt)}&prompt=be+friendly`;
      const { data } = await axios.get(url);

      // The API returns { status: 200, response: "..." }
      const result = data?.response;

      if (result) {
        await sock.sendMessage(threadId, { text: result });
      } else {
        await sock.sendMessage(threadId, { text: 'No response received from the ChatGPT API. Please try again later.' });
      }
    } catch (error) {
      console.error('Error interacting with the ChatGPT API:', error);
      await sock.sendMessage(threadId, { text: 'An error occurred while interacting with the ChatGPT API. Please try again later.' });
    }
  },
};