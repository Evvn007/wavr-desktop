// Lightweight offline keyword-to-icon mapping for Visual, Fisheye Visual, and
// Codestyle Visual lyric styles. Covers English plus common Hindi/Hinglish words.

const WORD_ICON_MAP: Record<string, string> = {
  // Love & emotion
  love: '❤️', loves: '❤️', loved: '❤️', loving: '❤️', heart: '❤️', hearts: '💕',
  baby: '💓', kiss: '💋', lips: '💋', hug: '🫂', cry: '💧', crying: '😭', tears: '💧',
  tear: '💧', smile: '✨', happy: '😊', sad: '🥀', broken: '💔', hurt: '💔',
  miss: '💭', dream: '💭', dreams: '🌙', soul: '✨', feel: '💫', feeling: '💫',
  // Night, sky & space
  star: '⭐', stars: '✨', shooting: '🌠', moon: '🌙', night: '🌙', nights: '🌃',
  midnight: '🕛', sky: '🌌', cloud: '☁️', clouds: '☁️', sun: '☀️', sunny: '☀️',
  light: '✨', lights: '💡', glow: '✨', shine: '✨', dark: '🌑', shadow: '👤',
  rain: '🌧️', raining: '🌧️', storm: '⛈️', thunder: '⚡', lightning: '⚡',
  // Elements & nature
  fire: '🔥', flame: '🔥', burn: '🔥', burning: '🔥', hot: '🔥', smoke: '💨',
  ice: '❄️', cold: '❄️', snow: '❄️', ocean: '🌊', sea: '🌊', wave: '🌊', waves: '🌊',
  water: '💧', rose: '🌹', roses: '🌹', flower: '🌸', flowers: '🌸', tree: '🌳',
  trees: '🌳', wood: '🪵', wind: '🍃', world: '🌍', earth: '🌍',
  // People, body & style
  you: '👤', me: '🫶', eye: '👁️', eyes: '👀', look: '👀', see: '👁️', head: '🧠',
  mind: '🧠', hands: '🤲', hand: '✋', angel: '🪽', devil: '😈', ghost: '👻',
  king: '👑', queen: '👑', crown: '👑', god: '🙏',
  // Music, objects & vibe
  music: '🎵', song: '🎶', sing: '🎤', dance: '💃', dancing: '💃', party: '🪩',
  car: '🚘', cars: '🚘', drive: '🚗', driving: '🚗', road: '🛣️', city: '🏙️',
  home: '🏠', house: '🏠', door: '🚪', phone: '📱', call: '📞', money: '💸',
  cash: '💵', gold: '🏆', diamond: '💎', diamonds: '💎', ring: '💍', earring: '💎',
  earrings: '💎', shoe: '👟', shoes: '👟', clock: '🕒', time: '⏳', wait: '⏳',
  minute: '🕒', forever: '♾️', wine: '🍷', drink: '🥂', coffee: '☕', flight: '✈️',
  fly: '🕊️', flying: '🕊️', camera: '📷', photo: '📸', ghosted: '👻', key: '🔑',
  // Common Hindi / Hinglish
  dil: '❤️', pyaar: '❤️', pyar: '❤️', ishq: '💕', mohabbat: '❤️', jaan: '💓',
  raat: '🌙', chand: '🌙', chaand: '🌙', taare: '✨', tare: '✨', sitare: '✨',
  aag: '🔥', baarish: '🌧️', barish: '🌧️', aansu: '💧', aankhein: '👀', aankhen: '👀',
  sapna: '💭', sapne: '🌙', duniya: '🌍', waqt: '⏳', khuda: '🙏', rab: '🙏',
  duaa: '🙏', zindagi: '✨', gaadi: '🚘', hawa: '🍃', nasha: '💫', yaad: '💭',
  yaadein: '💭', hasna: '😊', rona: '💧', khwab: '🌙', phool: '🌹',
};

const STRIP_RE = /^[^a-zA-Z0-9\u0900-\u097f]+|[^a-zA-Z0-9\u0900-\u097f]+$/g;

export function iconForWord(word: string): string | null {
  const clean = word.toLowerCase().replace(STRIP_RE, '');
  if (!clean) return null;
  return WORD_ICON_MAP[clean] ?? null;
}
