import * as cloud from "./storageCloud";
import * as local from "./storageLocal";
import { AUTH_ENABLED } from "./authConfig";

const B = AUTH_ENABLED ? cloud : local;
export const initStorage = B.initStorage;
export const storageInfo = B.storageInfo;
export const saveProgress = B.saveProgress;
export const logReview = B.logReview;
export const removeReview = B.removeReview;
export const getReviews = B.getReviews;
export const importReviews = B.importReviews;
export const clearReviews = B.clearReviews;
export const __resetStorageForTests = B.__resetStorageForTests;
// tiến độ trong RAM bị thay bằng bản gộp với máy chủ (chỉ bản tài khoản; bản trình duyệt không bao giờ gọi)
export const onDataReplaced = B.onDataReplaced || (() => () => {});
// bản lưu cũ có thể thiếu trường mới → trộn với bản mặc định
export const loadProgress = () => {
  const p = B.loadProgress();
  return p ? { ...freshProgress(), ...p } : freshProgress();
};

export const freshProgress = () => ({
  cards: {},
  stats: {},
  expedition: { distanceMeters: 0, conqueredRegions: {} },
  lists: [],
  settings: { newPerDay: 20 },
  createdAt: Date.now(),
});

// Gộp 2 bản tiến độ (khi nhập file): mỗi từ giữ bản ôn gần nhất;
// thống kê từng ngày lấy số lớn hơn; danh sách riêng gộp theo id.
export function mergeProgress(a, b) {
  const reset = Math.max(a.resetAt || 0, b.resetAt || 0);
  const resetDay = reset ? new Date(reset).toLocaleDateString("en-CA") : "";
  const cards = {};
  for (const src of [a.cards || {}, b.cards || {}]) {
    for (const [id, c] of Object.entries(src)) {
      if ((c.lastReviewed || 0) < reset) continue;
      if (!cards[id] || (c.lastReviewed || 0) > (cards[id].lastReviewed || 0))
        cards[id] = c;
    }
  }
  const stats = {};
  for (const src of [a.stats || {}, b.stats || {}]) {
    for (const [d, s] of Object.entries(src)) {
      if (resetDay && d < resetDay) continue;
      const m = stats[d] || {
        reviewed: 0,
        correct: 0,
        newLearned: 0,
        practiced: 0,
      };
      stats[d] = {
        reviewed: Math.max(m.reviewed, s.reviewed || 0),
        correct: Math.max(m.correct, s.correct || 0),
        newLearned: Math.max(m.newLearned, s.newLearned || 0),
        practiced: Math.max(m.practiced || 0, s.practiced || 0),
        ...(m.known || s.known
          ? { known: Math.max(m.known || 0, s.known || 0) }
          : {}),
      };
    }
  }
  const lists = [...(a.lists || [])];
  for (const l of b.lists || [])
    if (!lists.some((x) => x.id === l.id)) lists.push(l);
  return {
    ...a,
    cards,
    stats,
    lists,
    settings: { ...(b.settings || {}), ...(a.settings || {}) },
    resetAt: reset || undefined,
  };
}

// Tải file sao lưu JSON về máy; trả về mốc thời gian xuất.
export function downloadBackup(progress, dayKey, reviews = []) {
  const lastExportAt = Date.now();
  const data = {
    ...progress,
    lastExportAt,
    app: "toeic-recall",
    version: 3,
    reviews,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `toeic-recall-${dayKey}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  return lastExportAt;
}
