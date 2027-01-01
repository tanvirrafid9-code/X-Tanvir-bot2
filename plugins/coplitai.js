const axios = require('axios');

module.exports = {
  config: {
    name: 'copilot',
    aliases: ['coplitai', 'ai'], // 添加了 'coplitai' 作为别名
    permission: 0,
    prefix: true,
    description: 'Interact with the Copilot API using a prompt.',
    categories: 'AI',
    usages: [`${global.config.PREFIX}copilot <your prompt>`],
    credit: 'Developed by Mohammad Tanvir',
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId, getLink, message } = event;

    if (!args.length) {
      await sock.sendMessage(threadId, { text: 'Please provide a prompt to interact with the Copilot API.' });
      return;
    }

    const prompt = args.join(' ');

    // --- 检测是否为图片生成请求 (预留功能) ---
    const isImageRequest = /picture|image|photo|draw|create|make|generate/i.test(prompt);

    if (isImageRequest) {
      // 这里调用一个图片生成函数 (目前是预留的)
      await handleImageRequest(threadId, api, prompt);
      return;
    }

    // --- 处理普通文本对话 ---
    try {
      // 使用您提供的 Copilot API 端点
      const url = `https://r-bots-free-apis.co08.art/api/v1/api/copilot?text=${encodeURIComponent(prompt)}`;
      const { data } = await axios.get(url);

      // API 返回格式: { status: true, results: { text: "...", citations: [] } }
      const result = data?.results?.text;

      if (result) {
        // 限制回复长度，避免消息过长 (可根据需要调整)
        const maxLength = 2000;
        const finalResult = result.length > maxLength ? result.substring(0, maxLength) + '...' : result;
        await sock.sendMessage(threadId, { text: finalResult });
      } else {
        await sock.sendMessage(threadId, { text: 'No response received from the Copilot API. Please try again later.' });
      }
    } catch (error) {
      console.error('Error interacting with the Copilot API:', error);
      await sock.sendMessage(threadId, { text: 'An error occurred while interacting with the Copilot API. Please try again later.' });
    }
  },
};

// --- 预留的图片生成处理函数 ---
async function handleImageRequest(threadId, api, prompt) {
  const sock = api;
  // 这是一个占位函数。
  // 当您找到支持图片生成的 API 后，可以在这里实现真正的图片生成逻辑。
  // 例如，调用另一个图片生成 API，然后使用 api.sendMessage 发送图片。

  // 当前实现：告知用户图片生成功能需要配置。
  const reply = `🔮 I received your request for an image: "${prompt}".\n\n` +
                `⚠️ Image generation is not yet configured for this bot. ` +
                `Please wait for an update or try a text-based prompt.`;

  await sock.sendMessage(threadId, { text: reply });
}