
export type EmojiGroup = {
  key: string;
  icon: string;
  label: string;
  emojis: string[];
};

export const EMOJI_GROUPS: EmojiGroup[] = [
  {
    key: 'reactions',
    icon: '😀',
    label: 'Smileys & people',
    emojis: [
      '😂', '🥹', '😍', '🥰', '😊', '🙂', '😉', '😌', '😎', '🤩',
      '😅', '😄', '😁', '😆', '🤣', '🙃', '😇', '🤗', '🤔', '🤨',
      '😐', '😶', '🙄', '😴', '🤤', '😋', '😛', '😜', '🤪', '😝',
      '🥲', '😢', '😭', '😤', '😠', '😡', '🥺', '😳', '🤯', '😱',
      '😬', '😰', '😨', '🤥', '🤫', '🤭', '😷', '🤒', '🤕', '🤢',
      '👋', '🤝', '👍', '👎', '👏', '🙌', '🙏', '💪', '🤞', '✌️',
      '👌', '🤌', '☝️', '👆', '👇', '👉', '👈', '✋', '🖐️', '🤙',
      '💅', '👀', '🧠', '🫶', '🤲', '🙋', '🤷', '🤦', '💁', '🕺',
      '💃', '🧵', '🪡', '🧶', '👗', '👚', '👕', '👖', '🧥', '👘',
      '👔', '🥻', '🩱', '👙', '👠', '👟', '👞', '🥿', '👜', '👛',
    ],
  },
  {
    key: 'hearts',
    icon: '❤️',
    label: 'Hearts & symbols',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💖',
      '💗', '💓', '💞', '💕', '💘', '💝', '💯', '✨', '⭐', '🌟',
      '💫', '🔥', '⚡', '💥', '🎉', '🎊', '🥳', '🎁', '🏆', '🥇',
      '✅', '☑️', '❌', '⭕', '❗', '❓', '💬', '👑', '💎', '🔔',
    ],
  },
  {
    key: 'commerce',
    icon: '🛍️',
    label: 'Shopping & delivery',
    emojis: [
      '🛍️', '👜', '🎽', '📦', '🚚', '✈️', '📍', '🗓️', '⏰', '⌛',
      '💰', '💵', '💳', '🧾', '🏷️', '🔖', '📏', '📐', '✂️', '🪢',
      '🧺', '🧴', '🪞', '🖼️', '📸', '🎬', '🔍', '🔎', '📝', '📌',
    ],
  },
  {
    key: 'places',
    icon: '🌍',
    label: 'Travel & nature',
    emojis: [
      '🌍', '🌦️', '☀️', '🌙', '🌈', '🌸', '🌺', '🌻', '🌹', '🌿',
      '🍃', '🌴', '🏝️', '🏙️', '🏠', '🚗', '🛵', '🚲', '⛵', '🎡',
      '🍽️', '☕', '🍵', '🥤', '🍰', '🍫', '🍓', '🍊', '🥑', '🍯',
    ],
  },
];

export const ALL_EMOJIS: string[] = EMOJI_GROUPS.flatMap((group) => group.emojis);

export const EMOJI_KEYWORDS: Record<string, string> = {
  '😂': 'laugh cry funny lol',
  '🥹': 'grateful touched happy tears',
  '😍': 'love heart eyes adore',
  '🥰': 'love smile affection',
  '😎': 'cool sunglasses',
  '🤩': 'star struck amazed wow',
  '🤔': 'think hmm consider',
  '🙏': 'please thanks pray',
  '👍': 'yes ok good approve thumbs up',
  '👎': 'no bad thumbs down',
  '👏': 'clap applause well done',
  '🙌': 'celebrate praise hooray',
  '💪': 'strong power flex',
  '🔥': 'fire hot amazing lit',
  '💯': 'hundred perfect exactly',
  '✨': 'sparkle new shiny',
  '🎉': 'party celebrate congrats',
  '❤️': 'love heart red',
  '🧵': 'thread sew spool',
  '🪡': 'needle sew patch stitch',
  '🧶': 'yarn knit wool',
  '👗': 'dress gown',
  '👚': 'blouse top shirt',
  '👕': 'shirt tee tshirt',
  '👖': 'jeans trousers pants',
  '🧥': 'coat jacket',
  '👘': 'kimono robe',
  '👔': 'tie shirt formal',
  '🥻': 'sari traditional',
  '👠': 'heels shoe',
  '👟': 'sneaker trainer shoe',
  '👜': 'bag handbag purse',
  '🛍️': 'bag shopping buy bag it',
  '📦': 'parcel package box delivery',
  '🚚': 'delivery truck shipping',
  '📏': 'measure ruler size length',
  '📐': 'measure angle size',
  '✂️': 'cut scissors tailor custom',
  '🏷️': 'tag price label',
  '💰': 'money cash price',
  '💳': 'card pay payment',
  '🧾': 'receipt invoice bill',
  '⏰': 'time clock when deadline',
  '🗓️': 'date calendar schedule',
  '📸': 'photo camera picture',
  '✅': 'done yes check confirm',
  '❌': 'no wrong cancel',
  '👑': 'crown queen king best',
  '💎': 'gem diamond premium',
};

export function searchEmojis(query: string): string[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  return ALL_EMOJIS.filter((emoji) => {
    const keywords = EMOJI_KEYWORDS[emoji];
    return Boolean(keywords && keywords.includes(normalized));
  });
}

export const MAX_RECENT_EMOJIS = 16;

export const RECENT_EMOJIS_STORAGE_KEY = 'wiez.composer.recentEmojis.v1';
