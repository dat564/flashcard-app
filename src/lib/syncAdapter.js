// Adapter nối sync.js với tầng lưu trữ của app.
// Thẻ và cài đặt nằm trong state `progress` (useProgress tự lưu vào IndexedDB), nên ghi qua setProgress.
// Nhật ký ôn nằm ở kho `reviews`, đọc/ghi bằng getReviews / importReviews trong storage.js.
import { getReviews, importReviews } from "./storage";
import { cardTime } from "./syncMerge";

const MAIN_ID = /^\d+$/; // chỉ đồng bộ thẻ của kho chung (danh sách riêng chưa đồng bộ)
const DEVICE_KEYS = ["activeDeck", "reminder", "goalCelebrated"]; // cài đặt riêng từng thiết bị
const META_KEY = "toeic-recall-sync-settings-meta";

// JSON ổn định (khóa sắp xếp) để so sánh cài đặt
const stable = (v) =>
  v && typeof v === "object"
    ? Array.isArray(v)
      ? `[${v.map(stable).join(",")}]`
      : `{${Object.keys(v)
          .filter((k) => v[k] !== undefined)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
          .join(",")}}`
    : JSON.stringify(v);

const syncable = (s = {}) =>
  Object.fromEntries(Object.entries(s).filter(([k]) => !DEVICE_KEYS.includes(k)));
const deviceOnly = (s = {}) =>
  Object.fromEntries(Object.entries(s).filter(([k]) => DEVICE_KEYS.includes(k)));

const readMeta = () => {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) || "null");
  } catch {
    return null;
  }
};
const writeMeta = (m) => {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch {
    /* bỏ qua */
  }
};

export function createSyncAdapter({ getProgress, setProgress }) {
  return {
    async listCards() {
      return Object.entries(getProgress().cards || {})
        .filter(([id]) => MAIN_ID.test(id))
        .map(([id, card]) => ({ wordId: id, card }));
    },

    // Chỉ ghi đè thẻ nếu bản kéo về vẫn mới hơn bản hiện có (phòng khi bạn vừa chấm thẻ lúc đang đồng bộ)
    async putCards(items) {
      setProgress((p) => {
        const cards = { ...(p.cards || {}) };
        for (const { wordId, card } of items)
          if (cardTime(card) > cardTime(cards[wordId])) cards[wordId] = card;
        return { ...p, cards };
      });
    },

    async listReviews() {
      return (await getReviews())
        .filter((r) => MAIN_ID.test(String(r.c)))
        .map((r) => ({
          wordId: String(r.c),
          ts: r.t,
          g: r.g,
          ...(r.n === 0 || r.n === 1 ? { n: r.n } : {}),
        }));
    },

    async addReviews(items) {
      await importReviews(items.map((r) => ({ c: r.wordId, t: r.ts, g: r.g, n: r.n })));
    },

    // App chưa ghi mốc thời gian cho cài đặt, nên adapter tự phát hiện thay đổi bằng cách so sánh nội dung.
    // Lần đầu trên một thiết bị: updatedAt = 0, để bản trên máy chủ (nếu có) thắng cài đặt mặc định.
    async getSettings() {
      const data = syncable(getProgress().settings);
      const hash = stable(data);
      let meta = readMeta();
      if (!meta) meta = { hash, updatedAt: 0 };
      else if (meta.hash !== hash) meta = { hash, updatedAt: Date.now() };
      writeMeta(meta);
      return { data, updatedAt: meta.updatedAt };
    },

    async putSettings({ data, updatedAt }) {
      setProgress((p) => ({ ...p, settings: { ...deviceOnly(p.settings), ...data } }));
      writeMeta({ hash: stable(data), updatedAt });
    },
  };
}
