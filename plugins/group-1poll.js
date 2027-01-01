module.exports = {
  config: {
    name: 'poll',
    aliases: ['grppoll', 'grouppoll'],
    permission: 0,
    prefix: true,
    description: 'গ্রুপে প্রশ্ন সহ পোল বানাও। অপশন ; দিয়ে আলাদা করো',
    category: 'Group',
    usages: ['poll প্রশ্ন;অপশন1,অপশন2,অপশন3'],
  },

  start: async ({ api, event, args }) => {
    const sock = api;
    const { threadId, message, body, getPrefix } = event;

    // গ্রুপ চেক
    if (!threadId.endsWith('@g.us')) {
      return await sock.sendMessage(threadId, { text: '⚠️ *এই কমান্ড শুধু গ্রুপে কাজ করবে*' });
    }

    // কমান্ড থেকে আর্গুমেন্ট বের করা
    let text = body.trim();
    // যদি body তে কমান্ড নাম থাকে, সেটা বাদ দিতে হবে
    // কিন্তু আমাদের ইভেন্টে body পুরো মেসেজ, আর কমান্ড নাম আলাদা করা নেই, তাই আমরা args ব্যবহার করব
    // args হলো array of words after command name (since prefix true)
    if (!args || args.length === 0) {
      const prefix = await getPrefix();
      return await sock.sendMessage(threadId, { 
        text: `*উদাহরণ:*\n${prefix}poll তোমার ফেভারিট কি?;ক) কি,খ) হায়,গ) হ্যালো,ঘ) হুম\n*নিয়ম:* প্রশ্ন;অপশন1,অপশন2,অপশন3...` 
      });
    }

    // args[0] থেকে পুরো টেক্সট জোড়া লাগানো
    const fullText = args.join(' ');
    if (!fullText.includes(';')) {
      const prefix = await getPrefix();
      return await sock.sendMessage(threadId, { 
        text: `*উদাহরণ:*\n${prefix}poll তোমার ফেভারিট কি?;ক) কি,খ) হায়,গ) হ্যালো,ঘ) হুম\n*নিয়ম:* প্রশ্ন;অপশন1,অপশন2,অপশন3...` 
      });
    }

    let [question, optionsString] = fullText.split(';');
    question = question.trim();
    let options = optionsString.split(',').map(opt => opt.trim()).filter(opt => opt !== '');

    if (!question) {
      return await sock.sendMessage(threadId, { text: '*প্রশ্ন লিখো ভাই*' });
    }
    if (options.length < 2) {
      return await sock.sendMessage(threadId, { text: '*কমপক্ষে 2 টা অপশন দিতে হবে*' });
    }
    if (options.length > 12) {
      return await sock.sendMessage(threadId, { text: '*WhatsApp সর্বোচ্চ 12 টা অপশন সাপোর্ট করে*' });
    }

    // পোল পাঠানো
    await sock.sendMessage(threadId, {
      poll: {
        name: question,
        values: options,
        selectableCount: 1
      }
    }, { quoted: message });
  },
};