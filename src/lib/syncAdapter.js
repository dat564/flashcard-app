// MẪU adapter: nối sync.js với tầng lưu trữ IndexedDB hiện có của bạn.
// Đổi tên file thành syncAdapter.js rồi thay các lệnh gọi "TODO" bằng hàm thật trong src/lib.
//
// Gợi ý: README nói app đã có (1) ghi từng thẻ thay đổi vào IndexedDB `toeic-recall-db`
// (kho `cards`, `meta`, `reviews`) và (2) logic gộp khi nhập JSON. Dùng lại các hàm đó ở đây.

// TODO: import { ... } from "./storage";   // đổi theo tên file thật của bạn

export const syncAdapter = {
  // Trả về mọi thẻ đã học: [{ wordId, card }]
  async listCards() {
    // TODO: const all = await db.getAll("cards");
    // return all.map((card) => ({ wordId: String(card.id), card }));
    return [];
  },

  // Ghi các thẻ kéo từ server về (đã được quyết định là mới hơn bản local).
  async putCards(items) {
    // TODO: await db.putMany("cards", items.map((x) => x.card));
  },

  // Nhật ký ôn: [{ wordId, ts, rating, n, ... }]
  async listReviews() {
    // TODO: const all = await db.getAll("reviews");
    // return all.map((r) => ({ ...r, wordId: String(r.wordId ?? r.id), ts: r.ts }));
    return [];
  },

  async addReviews(items) {
    // TODO: await db.putMany("reviews", items);
  },

  // Cài đặt gồm: mức nhớ mục tiêu, từ mới/ngày, tham số FSRS cá nhân, mục tiêu tuần...
  // Quan trọng: mỗi lần người dùng đổi cài đặt, hãy lưu kèm updatedAt = Date.now().
  async getSettings() {
    // TODO: const s = await db.get("meta", "settings");
    // return s ? { data: s.data, updatedAt: s.updatedAt } : null;
    return null;
  },

  async putSettings({ data, updatedAt }) {
    // TODO: await db.put("meta", { key: "settings", data, updatedAt });
  },
};
