export const DEFAULT_AVATAR_EMOJI = "🐼";
export const DEFAULT_AVATAR_COLOR = "#F0A798";

export const AVATAR_EMOJIS = ["🐼", "🐻", "🐨", "🐯", "🦊", "🐸", "🐵", "🐱", "🐰", "🦄"];

export const AVATAR_COLORS = [
  { name: "Forest", value: "#B8D7C8" },
  { name: "Coral", value: "#F0A798" },
  { name: "Ocean", value: "#B1D7E0" },
  { name: "Sunshine", value: "#F3DBA0" },
  { name: "Berry", value: "#DEB7C7" },
  { name: "Violet", value: "#CBBCE0" },
  { name: "Leaf", value: "#C7D9A5" },
  { name: "Charcoal", value: "#C0CFCC" },
];

export function normalizeAvatarEmoji(value) {
  return AVATAR_EMOJIS.includes(value) ? value : DEFAULT_AVATAR_EMOJI;
}

export function normalizeAvatarColor(value) {
  return typeof value === "string" && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : DEFAULT_AVATAR_COLOR;
}