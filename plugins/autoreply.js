module.exports = {     
  config: {       
    name: 'autoreply1',       
    aliases: ['arp'],       
    permission: 0,       
    prefix: "both",       
    description: 'Automatically replies to specific messages from users.',       
    categories: 'greetings',       
    usages: ['hi', 'hello', 'hlw'],       
    credit: 'Developed by Mohammad Nayan'     
  },   

  start: async ({ api, event, args }) => {
    const sock = api;
    // কমান্ড হিসেবে কল করলে একটি সহায়ক বার্তা দেখাবে
    const helpMessage = `🤖 অটোরিপ্লাই সিস্টেম\n\nএই কমান্ডটি একটি অটোরিপ্লাই ফিচার। যখন কেউ "hi", "hello", বা "hlw" লিখবে, আমি স্বয়ংক্রিয়ভাবে রিপ্লাই দিব।\n\nকোনো অতিরিক্ত অপশন (on/off) প্রযোজ্য নয়।`;
    await sock.sendMessage({ body: helpMessage }, event.threadID, event.messageID);
  },

  event: async ({ event, api }) => {
    const sock = api;     
    const { threadID, body } = event;           
    if (!body) return;
    const userMessage = body.toLowerCase();               

    // Random message list  
    const replies = [
      `🌐━━━━━━━━━━━━━━━━━━🌐
✨ হ্যালো! আমি 🤖 Tanvir-BHai-Bot ✨
🌐━━━━━━━━━━━━━━━━━━🌐

👉 কিভাবে সাহায্য করতে পারি?
📌 আরও জানতে ও কমান্ড দেখতে লিখুন: .menu`,

      `🌸━━━━━━━━━━━━━━━━━━🌸
💖 হ্যালো! আমি Tanvir-Sweet-Bot 💖
🌸━━━━━━━━━━━━━━━━━━🌸

✨ কেমন আছেন? 
👉 আরও জানতে ও কমান্ড দেখতে লিখুন: .menu`,

      `🌷━━━━━━━━━━━━━━━━━━🌷
😊 হাই! আমি Tanvir-Friend-Bot 🌷
━━━━━━━━━━━━━━━━━━

💌 সবসময় আপনার পাশে আছি।
👉 আরও জানতে ও কমান্ড দেখতে লিখুন: .menu`,

      `🌹━━━━━━━━━━━━━━━━━━🌹
🥰 হ্যালো! আমি Tanvir-Love-Bot 🌹
━━━━━━━━━━━━━━━━━━

💖 আমি কি আপনার সাথে কিছু সময় কাটাতে পারি?
👉 আরও জানতে ও কমান্ড দেখতে লিখুন: .menu`
    ];

    if (userMessage === 'hi' || userMessage === 'hello' || userMessage === 'hlw') {              
      const randomReply = replies[Math.floor(Math.random() * replies.length)];
      await sock.sendMessage({
        body: randomReply
      }, threadID);     
    }   
  } 
};