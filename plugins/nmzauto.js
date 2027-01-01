if (!global.namazIntervals) global.namazIntervals = {};
if (!global.namazState) global.namazState = {};

module.exports = {
  config: {
    name: "namazauto",
    permission: 2,
    prefix: true,
    category: "group",
    credit: "XAHID PRIME 💸"
  },

  cleanup: (threadId) => {
    if (global.namazIntervals[threadId]) {
      clearInterval(global.namazIntervals[threadId]);
      delete global.namazIntervals[threadId];
    }
    if (global.namazState[threadId]) {
      delete global.namazState[threadId];
    }
  },

  start: async ({ event, api, args }) => {
    const sock = api;
    const { threadId, senderId } = event;

    const botAdmins = (global.config.admin || []).map(id =>
      id.includes("@") ? id : id + "@s.whatsapp.net"
    );

    const metadata = await api.groupMetadata(threadId);
    const groupAdmins = metadata.participants
    .filter(p => p.admin)
    .map(p => p.id);

    if (!groupAdmins.includes(senderId) && !botAdmins.includes(senderId)) {
      return sock.sendMessage(threadId, {
        text: "🚫 Only admins or owners can use this command!"
      });
    }

    const action = args[0]?.toLowerCase();

    const schedule = [
      { name: "Fajr", start: "04:15", end: "05:00" },
      { name: "Dhuhr", start: "12:55", end: "13:45" },
      { name: "Asr", start: "16:40", end: "17:15" },
      { name: "Maghrib", start: "18:25", end: "18:40" },
      { name: "Isha", start: "20:00", end: "20:45" },
      { name: "Jummah", start: "13:15", end: "14:00" }
    ];

    const getMinutes = (time) => {
      const [h, m] = time.split(":").map(Number);
      return h * 60 + m;
    };

    if (action === "on") {
      if (global.namazIntervals[threadId]) {
        return sock.sendMessage(threadId, {
          text: "⚠️ Namaz Auto Already ON!"
        });
      }

      global.namazState[threadId] = { locked: false };

      global.namazIntervals[threadId] = setInterval(async () => {
        try {
          const now = new Date(
            new Date().toLocaleString("en-US", { timeZone: "Asia/Dhaka" })
          );

          const current = now.getHours() * 60 + now.getMinutes();
          const day = now.getDay();
          const state = global.namazState[threadId];

          for (const p of schedule) {
            if (p.name === "Jummah" && day !== 5) continue;

            const start = getMinutes(p.start);
            const end = getMinutes(p.end);

            if (current >= start && current < start + 1 && !state.locked) {
              await api.groupSettingUpdate(threadId, "announcement");
              await sock.sendMessage(threadId, {
                text: `🕌 *${p.name} এর সময় হয়েছে*\n\nগ্রুপ লক করা হলো। সবাই নামাজ আদায় করে নাও।`
              });
              state.locked = true;
            }

            if (current >= end && current < end + 1 && state.locked) {
              await api.groupSettingUpdate(threadId, "not_announcement");
              await sock.sendMessage(threadId, {
                text: `🟢 *${p.name} শেষ*\n\nগ্রুপ আনলক করা হলো।`
              });
              state.locked = false;
            }
          }
        } catch (e) {
          console.log("Namaz Error:", e.message);
          module.exports.cleanup(threadId);
        }
      }, 60000);

      return sock.sendMessage(threadId, {
        text: `🟢 Namaz Auto System ACTIVATED\n৭ দিনই কাজ করবে। জুম্মা শুধু শুক্রবার চলবে।`
      });
    }

    if (action === "off") {
      if (!global.namazIntervals[threadId]) {
        return sock.sendMessage(threadId, {
          text: "⚠️ Already OFF!"
        });
      }

      module.exports.cleanup(threadId);

      return sock.sendMessage(threadId, {
        text: "🔴 Namaz Auto System Deactivated!"
      });
    }

    return sock.sendMessage(threadId, {
      text: ".namazauto on\n.namazauto off"
    });
  }
};