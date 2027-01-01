let translate;
try {
  translate = require('@vitalets/google-translate-api');
} catch (e) {
  translate = null;
}

module.exports = {
  config: {
    name: 'quran',
    aliases: ['surah', 'quranmenu', 'surahmenu', 'surahlist'],
    permission: 0,
    prefix: 'both',
    categorie: 'Islamic',
    credit: 'Developed by Striker Tanvir',
    description: 'Get Quran Surah details, explanation & audio',
    usages: [
      `${global.config.PREFIX}quran <number/name>`,
      `${global.config.PREFIX}quran menu`
    ]
  },
  start: async ({ event, api }) => {
    const sock = api;
    const { threadId } = event;

    // --------------- args ফিক্স ---------------
    let args = [];

    if (event.body) {
      const raw = event.body.trim();
      const prefixUsed = raw.startsWith(global.config.PREFIX) ? global.config.PREFIX : '';

      if (prefixUsed) {
        // প্রিফিক্স ও কমান্ড বাদ দিয়ে বাকিটা নেওয়া
        const afterPrefix = raw.slice(prefixUsed.length).trim();
        const parts = afterPrefix.split(/\s+/);
        // প্রথম অংশ কমান্ড, বাকি অংশ args
        args = parts.slice(1);
      } else {
        // no‑prefix মোড
        const parts = raw.split(/\s+/);
        if (parts.length > 1) {
          args = parts.slice(1);
        }
      }
    }
    // --------------------------------------

    try {
      let botNumber = 'unknown';
      try {
        if (api.user) botNumber = api.user.id;
        else {
          const me = await api.getMe();
          botNumber = me.id;
        }
      } catch (e) {}

      const statusQuote = {
        key: {
          fromMe: false,
          participant: '0@s.whatsapp.net',
          remoteJid: 'status@broadcast',
        },
        message: {
          contactMessage: {
            displayName: 'TANVIR-MD',
            vcard: `BEGIN:VCARD\nVERSION:3.0\nN:;a,;;;\nFN:TANVIR-MD\nitem1.TEL;waid=${botNumber.split('@')[0]}:${botNumber.split('@')[0]}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`,
          },
        },
      };

      const footer = '\n> *_ᴩᴏᴡᴇʀᴇᴅ ʙʏ ꜱᴛʀɪᴋᴇʀ ᴛᴀɴᴠɪʀ_*';

      const fetchJson = async (url) => {
        const res = await fetch(url);
        return res.json();
      };

      const firstArg = args[0]?.toLowerCase();

      // মেনু অথবা কোনো আর্গুমেন্ট না থাকলে
      if (!firstArg || firstArg === 'menu') {
        const spinnerFrames = ['◜', '◠', '◝', '◞', '◡', '◟'];
        let sentMsg = await sock.sendMessage(
          threadId,
          { text: `📖 Loading Quran menu... ${spinnerFrames[0]}` },
          { quoted: statusQuote }
        );
        const msgKey = sentMsg.key;

        for (const frame of spinnerFrames) {
          await delay(400);
          await sock.sendMessage(threadId, {
            text: `📖 Loading Quran menu... ${frame}`,
            edit: msgKey,
          });
        }

        const menuText = getMenuText();
        await delay(400);
        await sock.sendMessage(threadId, {
          text: menuText + footer,
          edit: msgKey,
        });
        return;
      }

      const surahInput = args[0];
      const spinnerFrames = ['◜', '◠', '◝', '◞', '◡', '◟'];

      let sentMsg = await sock.sendMessage(
        threadId,
        { text: `🔍 Fetching Surah ${surahInput}... ${spinnerFrames[0]}` },
        { quoted: statusQuote }
      );
      const msgKey = sentMsg.key;

      for (const frame of spinnerFrames) {
        await delay(400);
        await sock.sendMessage(threadId, {
          text: `🔍 Fetching Surah ${surahInput}... ${frame}`,
          edit: msgKey,
        });
      }

      let surahNumber = null;

      // প্রথম API চেষ্টা
      try {
        const listRes = await fetchJson('https://api.alquran.cloud/v1/surah');
        const surahList = listRes.data || [];
        const input = surahInput.toLowerCase().trim();
        const found = surahList.find(
          (s) =>
            s.number === Number(surahInput) ||
            s.englishName?.toLowerCase()?.startsWith(input) ||
            s.name?.toLowerCase()?.includes(input) ||
            s.englishNameTranslation?.toLowerCase()?.includes(input)
        );
        if (found) surahNumber = found.number;
      } catch (e) {
        console.log('Primary API list failed, attempting fallback...');
      }

      // ফলব্যাক API
      if (!surahNumber) {
        try {
          const oldList = await fetchJson('https://quran-endpoint.vercel.app/quran');
          const surahList = oldList.data || [];
          const cleanedInput = surahInput.toLowerCase().trim();
          const surahData = surahList.find(
            (s) =>
              s.number === Number(cleanedInput) ||
              s.asma?.ar?.short?.toLowerCase() === cleanedInput ||
              s.asma?.en?.short?.toLowerCase().startsWith(cleanedInput) ||
              s.asma?.en?.long?.toLowerCase() === cleanedInput
          );
          if (surahData) surahNumber = surahData.number;
        } catch (e) {
          console.log('Both API sources failed.');
        }
      }

      if (!surahNumber) {
        await sock.sendMessage(threadId, {
          text: `❌ Couldn't find surah with number or name "${surahInput}"` + footer,
          edit: msgKey,
        });
        return;
      }

      // সুরা ডেটা আনা
      let json;
      try {
        const res = await fetch(`https://api.alquran.cloud/v1/surah/${surahNumber}`);
        if (res.ok) {
          const data = await res.json();
          json = {
            data: {
              number: data.data.number,
              asma: {
                ar: { long: data.data.name },
                en: { long: data.data.englishName },
              },
              type: { en: data.data.revelationType === 'Meccan' ? 'Meccan' : 'Medinan' },
              ayahCount: data.data.numberOfAyahs,
              tafsir: { id: data.data.englishNameTranslation || '—' },
              recitation: {
                full: `https://cdn.alquran.cloud/media/audio/ayah/AbdulBasetAbdulsamad/${surahNumber}001`,
              },
            },
          };
        } else {
          throw new Error('Primary fetch failed');
        }
      } catch (e) {
        // শেষ ফলব্যাক
        const res = await fetch(`https://quran-endpoint.vercel.app/quran/surah/${surahNumber}`);
        if (!res.ok) throw new Error('All APIs failed');
        json = await res.json();
      }

      const tafsirId = json.data.tafsir?.id || 'Tafsir not available';

      let tafsirUrdu = '';
      let tafsirEnglish = '';
      let translationSuccess = false;

      if (translate && tafsirId && tafsirId !== 'Tafsir not available') {
        try {
          const [urduRes, enRes] = await Promise.all([
            translate(tafsirId, { to: 'ur' }),
            translate(tafsirId, { to: 'en' }),
          ]);
          tafsirUrdu = urduRes.text;
          tafsirEnglish = enRes.text;
          translationSuccess = true;
        } catch (transErr) {
          console.error('Translation failed, using original tafsir:', transErr);
        }
      }

      let caption = `🕋 *Quran: The Holy Book*\n\n📖 *Surah ${json.data.number}: ${json.data.asma.ar.long}*\n(${json.data.asma.en.long})\n\n💫 *Type:* ${json.data.type.en}\n✅ *Ayahs:* ${json.data.ayahCount}\n\n`;

      if (translationSuccess) {
        caption += `⚡ *Tafsir (Urdu):*\n${tafsirUrdu}\n\n⚡ *Tafsir (English):*\n${tafsirEnglish}`;
      } else {
        caption += `⚡ *Tafsir (ID):*\n${tafsirId}`;
      }
      caption += footer;

      await sock.sendMessage(threadId, {
        image: { url: 'https://files.catbox.moe/rexuf8.jpg' },
        caption: caption,
        edit: msgKey,
      });

      if (json.data.recitation?.full) {
        try {
          await sock.sendMessage(
            threadId,
            {
              audio: { url: json.data.recitation.full },
              mimetype: 'audio/mpeg',
              ptt: true,
            },
            { quoted: statusQuote }
          );
        } catch (audioErr) {
          console.error('Audio send failed:', audioErr);
        }
      }
    } catch (error) {
      console.error('Quran command error:', error);
      await sock.sendMessage(threadId, {
        text: `❌ Error: ${error.message || 'Something went wrong'}\n\n> *_ᴩᴏᴡᴇʀᴇᴅ ʙʏ ꜱᴛʀɪᴋᴇʀ ᴛᴀɴᴠɪʀ_*`,
      });
    }
  },
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getMenuText() {
  return `❤️  ⊷┈ *QURAN KAREEM* ┈⊷  🤍

 💫 All surah and their numbers list
For getting surah type .surah 36 💫🌸 

1. 🕌 Al-Fatiha (The Opening) - الفاتحہ
2. 🐄 Al-Baqarah (The Cow) - البقرہ
3. 🏠 Aali Imran (The Family of Imran) - آل عمران
4. 👩 An-Nisa' (The Women) - النساء
5. 🍽️ Al-Ma'idah (The Table Spread) - المائدہ
... (114 total surahs)

📌 *Type .quran <number> for full details*`;
}