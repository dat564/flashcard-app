// Nối kết quả luyện thi với thẻ từ vựng: câu Part 5/6 làm sai → các từ trong đáp án (đáp án đúng và đáp án đã chọn)
// được kéo vào lịch ôn. Hàm thuần, dễ kiểm thử.
import { startOfDay } from "./utils";

const MAX_BOOST = 60; // giữ danh sách từ mới ưu tiên gọn, tránh phình bản lưu

// Đáp án dạng một từ hoặc cụm ngắn (không phải cả câu) mới đáng tra trong kho từ
const shortOption = (s) => s && s.length <= 24 && s.trim().split(/\s+/).length <= 2;

// Các từ liên quan tới những câu Part 5/6 làm sai (chỉ câu đã trả lời), không trùng, viết thường
export function mistakeWords(units, answers) {
  const out = [];
  const seen = new Set();
  const add = (s) => {
    const k = s.trim().toLowerCase();
    if (!k || seen.has(k)) return;
    seen.add(k);
    out.push(k);
  };
  for (const u of units) {
    if (u.part !== 5 && u.part !== 6) continue;
    for (const q of u.questions) {
      const a = answers[q.id];
      if (a == null || a === q.answer) continue;
      for (const i of [q.answer, a]) if (shortOption(q.options[i])) add(q.options[i]);
    }
  }
  return out;
}

// Áp vào tiến độ: từ đã có thẻ → hẹn ôn từ hôm nay (nếu đang hẹn muộn hơn); từ chưa học → lên đầu hàng từ mới.
// lookup(word) trả về từ trong kho chung hoặc null. Trả về { progress, boosted: [từ] } (boosted: những từ thực sự thay đổi).
export function boostFromExam(progress, candidates, lookup, now = Date.now()) {
  const today = startOfDay(now);
  const cards = { ...(progress.cards || {}) };
  const boostIds = [...(progress.settings?.boostIds || [])];
  const boosted = [];
  const done = new Set();
  for (const raw of candidates) {
    const w = lookup(raw);
    if (!w || done.has(w.id)) continue;
    done.add(w.id);
    const c = cards[w.id];
    if (c) {
      if ((c.dueAt || 0) > today) {
        cards[w.id] = { ...c, dueAt: today };
        boosted.push(w.word);
      }
    } else if (!boostIds.includes(w.id)) {
      boostIds.push(w.id);
      boosted.push(w.word);
    }
  }
  if (!boosted.length) return { progress, boosted };
  return {
    progress: { ...progress, cards, settings: { ...(progress.settings || {}), boostIds: boostIds.slice(-MAX_BOOST) } },
    boosted,
  };
}
