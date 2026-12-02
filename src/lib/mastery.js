import { retrievability, dueAt } from "./srs";
import { TOPIC_LABEL } from "./levels";

// Bản đồ chinh phục: mỗi chủ đề TOEIC là một "vùng đất". Vùng sáng dần theo mức độ nhớ VỮNG của các từ,
// không theo số lần lật thẻ. Mức nhớ của một từ lấy từ stability của FSRS (số ngày để xác suất nhớ còn 90%).
export const SOLID_DAYS = 7; // nhớ được ≥ 1 tuần: "vững"
export const MASTER_DAYS = 21; // nhớ được ≥ 3 tuần: "thuộc"
const WEIGHT = { new: 0, learning: 0.25, solid: 0.6, mastered: 1 };
export const STAR_AT = [0.25, 0.5, 0.8]; // 1 sao / 2 sao / 3 sao (= đã chinh phục)

export const stabilityOf = (c) => (!c ? 0 : c.stability > 0 ? c.stability : c.interval || 0);

export function wordLevel(card) {
  if (!card) return "new";
  const s = stabilityOf(card);
  return s >= MASTER_DAYS ? "mastered" : s >= SOLID_DAYS ? "solid" : "learning";
}

export const starsOf = (pct) => STAR_AT.filter((t) => pct >= t).length;

// Trả về mảng vùng theo thứ tự TOPIC_LABEL: { code, label, total, new, learning, solid, mastered,
//   learned, due, pct (0–1), stars (0–3), avgR (xác suất nhớ trung bình của từ đã học, null nếu chưa học) }
export function topicMastery(deck, cards, now = Date.now()) {
  const rows = new Map(
    Object.entries(TOPIC_LABEL).map(([code, label]) => [
      code,
      { code, label, total: 0, new: 0, learning: 0, solid: 0, mastered: 0, learned: 0, due: 0, sumR: 0 },
    ])
  );
  for (const w of deck) {
    const r = rows.get(w.t);
    if (!r) continue;
    const c = cards[w.id];
    const lv = wordLevel(c);
    r.total += 1;
    r[lv] += 1;
    if (c) {
      r.learned += 1;
      r.sumR += retrievability(c, now);
      if (dueAt(c) <= now) r.due += 1;
    }
  }
  return [...rows.values()]
    .filter((r) => r.total > 0)
    .map(({ sumR, ...r }) => {
      const score = r.learning * WEIGHT.learning + r.solid * WEIGHT.solid + r.mastered * WEIGHT.mastered;
      const pct = r.total ? score / r.total : 0;
      return { ...r, pct, stars: starsOf(pct), avgR: r.learned ? sumR / r.learned : null };
    });
}

// Tổng quan toàn bản đồ (trung bình theo số từ, không theo số vùng)
export function overallMastery(regions) {
  const total = regions.reduce((a, r) => a + r.total, 0);
  const score = regions.reduce((a, r) => a + r.pct * r.total, 0);
  return {
    total,
    learned: regions.reduce((a, r) => a + r.learned, 0),
    pct: total ? score / total : 0,
    conquered: regions.filter((r) => r.stars === 3).length,
  };
}

// Vùng cần củng cố nhất: xác suất nhớ trung bình thấp nhất trong các vùng đã học ≥ minLearned từ
export function weakestRegion(regions, minLearned = 3) {
  const ok = regions.filter((r) => r.learned >= minLearned && r.avgR != null);
  return ok.length ? ok.reduce((a, b) => (b.avgR < a.avgR ? b : a)) : null;
}
