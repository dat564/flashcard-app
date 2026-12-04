// Logic gộp thuần (không gọi mạng) để dễ test.

// Lấy mốc thời gian (ms) của một thẻ. Chỉnh cho khớp tên trường thật trong thẻ của bạn.
export function cardTime(card) {
  if (!card) return 0;
  const v = card.updatedAt ?? card.updated_at ?? card.last ?? card.lastReview ?? card.last_review ?? 0;
  if (typeof v === "number") return v;
  const t = Date.parse(v);
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Gộp thẻ theo từng từ: bản có mốc thời gian mới hơn thắng, bằng nhau thì bỏ qua.
 * @param {Map<string,{card:object,time:number}>} local
 * @param {Map<string,{card:object,time:number}>} remote
 * @returns {{toLocal:Array, toRemote:Array}}
 */
export function mergeCards(local, remote) {
  const toLocal = [];
  const toRemote = [];
  const ids = new Set([...local.keys(), ...remote.keys()]);
  for (const id of ids) {
    const l = local.get(id);
    const r = remote.get(id);
    if (l && !r) toRemote.push({ wordId: id, card: l.card, time: l.time });
    else if (!l && r) toLocal.push({ wordId: id, card: r.card, time: r.time });
    else if (l.time > r.time) toRemote.push({ wordId: id, card: l.card, time: l.time });
    else if (r.time > l.time) toLocal.push({ wordId: id, card: r.card, time: r.time });
  }
  return { toLocal, toRemote };
}

export const reviewKey = (wordId, ts) => `${wordId}|${ts}`;

/**
 * Nhật ký ôn chỉ thêm: lấy phần còn thiếu ở mỗi phía (khử trùng theo wordId + ts).
 * @param {Array<{wordId:string,ts:number}>} local
 * @param {Array<{wordId:string,ts:number}>} remote
 */
export function diffReviews(local, remote) {
  const localKeys = new Set(local.map((r) => reviewKey(r.wordId, r.ts)));
  const remoteKeys = new Set(remote.map((r) => reviewKey(r.wordId, r.ts)));
  return {
    toRemote: local.filter((r) => !remoteKeys.has(reviewKey(r.wordId, r.ts))),
    toLocal: remote.filter((r) => !localKeys.has(reviewKey(r.wordId, r.ts))),
  };
}

/** Cài đặt: bản mới hơn thắng. Trả về "local" | "remote" | "same". */
export function pickSettings(local, remote) {
  const lt = local?.updatedAt ?? 0;
  const rt = remote?.updatedAt ?? 0;
  if (!local && !remote) return "same";
  if (local && !remote) return "local";
  if (!local && remote) return "remote";
  if (lt > rt) return "local";
  if (rt > lt) return "remote";
  return "same";
}
