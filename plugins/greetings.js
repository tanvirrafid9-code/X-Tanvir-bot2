module.exports = {
  config: {
    name: 'autoreply',
    aliases: ['ar'],
    permission: 0,
    prefix: 'both',
    description: 'Automatically replies to specific messages from users.',
    categories: 'greetings',
    usages: ['ck', 'hello', 'hlw'],
    credit: 'Developed by Mohammad Nayan'
  },

  start: async function ({ api, event, args }) {
    const sock = api;
    const { threadId, body } = event;
    const userMessage = body.toLowerCase();

    if (userMessage === 'ck' || userMessage === 'hello' || userMessage === 'hlw') {
      await sock.sendMessage(threadId, {
        text: 'Hi, How can I help you?\nYou can use .menu for more info and commands.'
      });
    }
  }
};