const axios = require('axios');

module.exports = {
  config: {
    name: 'gpt5',
    aliases: ['gpt5ai', 'gpt5ai'], 
    permission: 0,
    prefix: true,
    description: 'Interact with GPT-5 API (text & image generation).',
    categories: 'AI',
    usages: [`${global.config.PREFIX}gpt5 <your prompt>`],
    credit: 'Developed by Mohammad Tanvir',
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId, message } = event;   // message ডিস্ট্রাকচার

    if (!args.length) {
      await sock.sendMessage(threadId, { text: 'Please provide a prompt to interact with the GPT-5 API.' }, { quoted: message });
      return;
    }

    const prompt = args.join(' ');

    const isImageRequest = /picture|image|photo|draw|create|make|generate/i.test(prompt);

    if (isImageRequest) {
      await handleImageGeneration(threadId, api, prompt, message); // message পাস
      return;
    }

    try {
      const url = `https://r-bots-free-apis.co08.art/api/v1/api/gpt-5?q=${encodeURIComponent(prompt)}`;
      const { data } = await axios.get(url);

      const result = data?.response || data?.results || data?.text;

      if (result) {
        const maxLength = 2000;
        const finalResult = result.length > maxLength ? result.substring(0, maxLength) + '...' : result;
        await sock.sendMessage(threadId, { text: finalResult }, { quoted: message });
      } else {
        await sock.sendMessage(threadId, { text: 'No response received from the GPT-5 API. Please try again later.' }, { quoted: message });
      }
    } catch (error) {
      console.error('Error interacting with the GPT-5 API:', error);
      await sock.sendMessage(threadId, { text: 'An error occurred while interacting with the GPT-5 API. Please try again later.' }, { quoted: message });
    }
  },
};

async function handleImageGeneration(threadId, api, prompt, message) {
  const sock = api; // প্যারামিটার message
  try {
    const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=512&height=512&nologo=true`;

    await sock.sendMessage(threadId, { 
      text: `🖼️ Here is your generated image:\n${imageUrl}\n\n(Click the link to view or download.)` 
    }, { quoted: message });

  } catch (error) {
    console.error('Error generating image:', error);
    await sock.sendMessage(threadId, { 
      text: '❌ Failed to generate image. Please try again later.' 
    }, { quoted: message });
  }
}