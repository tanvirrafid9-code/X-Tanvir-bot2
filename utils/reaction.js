const axios = require("axios");
const { fetchGif, gifToVideo } = require("./fetchGif");
const { safeReact, getTargetUser } = require("./tools");

// ─────────────────────────────────────────────
// nekos.best API v2
// ─────────────────────────────────────────────
const BASE = "https://nekos.best/api/v2";

const reactions = {
  // ── Emotions ──
  cry:       { emoji: "😢", action: "is crying" },
  blush:     { emoji: "😊", action: "is blushing at" },
  smile:     { emoji: "😁", action: "smiled at" },
  happy:     { emoji: "😄", action: "is happy with" },
  smug:      { emoji: "😏", action: "is smug at" },
  pout:      { emoji: "😤", action: "is pouting at" },
  confused:  { emoji: "😕", action: "is confused by" },
  bored:     { emoji: "😑", action: "is bored with" },
  angry:     { emoji: "😡", action: "is angry at" },
  shocked:   { emoji: "😲", action: "is shocked by" },
  laugh:     { emoji: "😂", action: "laughed at" },
  think:     { emoji: "🤔", action: "is thinking about" },
  bleh:      { emoji: "😛", action: "goes bleh at" },
  yawn:      { emoji: "🥱", action: "yawns at" },
  teehee:    { emoji: "🤭", action: "teehees at" },

  // ── Touch / Actions ──
  hug:       { emoji: "🤗", action: "hugged" },
  cuddle:    { emoji: "🫂", action: "cuddled" },
  pat:       { emoji: "🫶", action: "patted" },
  kiss:      { emoji: "💋", action: "kissed" },
  peck:      { emoji: "😘", action: "gave a peck to" },
  bite:      { emoji: "🦷", action: "bit" },
  nom:       { emoji: "🍽️", action: "is nomming" },
  tickle:    { emoji: "🤣", action: "tickled" },
  poke:      { emoji: "👉", action: "poked" },
  handhold:  { emoji: "🤝", action: "is holding hands with" },
  handshake: { emoji: "🫱", action: "shook hands with" },
  feed:      { emoji: "🍴", action: "fed" },
  carry:     { emoji: "💪", action: "carried" },
  kabedon:   { emoji: "🫦", action: "kabedoned" },
  blowkiss:  { emoji: "💨💋", action: "blew a kiss at" },
  lappillow: { emoji: "🛌", action: "gave a lap pillow to" },

  // ── Fun / Playful ──
  bonk:      { emoji: "🔨", action: "bonked" },
  slap:      { emoji: "✊",  action: "slapped" },
  punch:     { emoji: "👊", action: "punched" },
  kick:      { emoji: "🦵", action: "kicked" },
  yeet:      { emoji: "🚀", action: "yeeted" },
  baka:      { emoji: "🙄", action: "called baka to" },

  // ── Greetings / Social ──
  wave:      { emoji: "👋", action: "waved at" },
  highfive:  { emoji: "✋", action: "high-fived" },
  clap:      { emoji: "👏", action: "clapped for" },
  salute:    { emoji: "🫡", action: "saluted" },
  thumbsup:  { emoji: "👍", action: "gave thumbs up to" },
  wink:      { emoji: "😉", action: "winked at" },
  nod:       { emoji: "🙂", action: "nodded at" },
  nope:      { emoji: "🙅", action: "said nope to" },
  shrug:     { emoji: "🤷", action: "shrugged at" },
  stare:     { emoji: "👀", action: "is staring at" },
  facepalm:  { emoji: "🤦", action: "facepalmed at" },
  tableflip: { emoji: "😤", action: "flipped the table at" },

  // ── Movement ──
  dance:     { emoji: "💃", action: "danced with" },
  spin:      { emoji: "🌀", action: "spun around with" },
  run:       { emoji: "🏃", action: "ran away from" },
  shake:     { emoji: "🤝", action: "shook" },
  wag:       { emoji: "🐾", action: "wagged tail at" },

  // ── Misc ──
  sip:       { emoji: "☕", action: "sips tea ignoring" },
  nya:       { emoji: "🐱", action: "nyas at" },
};

/**
 * Send a reaction GIF
 * @param {Object} options
 * @param {Object} options.event - bot event
 * @param {Object} options.api - bot api
 * @param {string} options.reactionKey - e.g. "hug", "kiss"
 */
async function sendReaction({ event, api, reactionKey }) {
  const { threadId, senderId, message } = event;

  if (!reactions[reactionKey]) {
    throw new Error(`Unknown reaction: ${reactionKey}`);
  }

  const reactionType = reactions[reactionKey];

  // React with emoji
  await safeReact(event, reactionType.emoji);

  // Target user
  const mentionedUser = getTargetUser(event);
  const sender = `@${senderId.split("@")[0]}`;

  let caption = "";
  let mentionsList = [senderId];

  if (mentionedUser) {
    const target = `@${mentionedUser.split("@")[0]}`;
    caption = `${sender} ${reactionType.action} ${target}`;
    mentionsList.push(mentionedUser);
  } else {
    // Check group
    let isGroup = false;
    try {
      await api.groupMetadata(threadId);
      isGroup = true;
    } catch (e) {}

    if (isGroup) {
      caption = `${sender} ${reactionType.action} everyone!`;
    } else {
      caption = `${sender} ${reactionType.action}`;
    }
  }

  // Fetch + convert
  const res = await axios.get(`${BASE}/${reactionKey}`);
  const gifUrl = res.data.results[0].url;
  const gifBuffer = await fetchGif(gifUrl);
  const videoBuffer = await gifToVideo(gifBuffer);

  // Send
  await api.sendMessage(
    threadId,
    {
      video: videoBuffer,
      caption: caption,
      gifPlayback: true,
      mentions: mentionsList.filter(Boolean),
    },
    { quoted: message }
  );
}

module.exports = {
  reactions,
  sendReaction,
  reactionNames: Object.keys(reactions),
};
