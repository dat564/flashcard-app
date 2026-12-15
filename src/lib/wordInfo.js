// Thông tin mở rộng của từ: họ từ (tự dựng từ kho từ), cụm đi kèm (collocation) và câu ví dụ bổ sung
// (từ src/data/enrich/*.json, khóa theo chính từ viết thường). File enrich là tùy chọn: thiếu thì thẻ vẫn như cũ.
import { sameFamily } from "./quiz";

const loaders = import.meta.glob("../data/enrich/*.json");

let enrich = new Map();
let enrichLoading = null;

export function loadEnrich() {
  if (!enrichLoading) {
    enrichLoading = Promise.all(
      Object.keys(loaders)
        .sort()
        .map((k) =>
          loaders[k]().then(
            (m) => m.default || m,
            () => ({}) // một file lỗi không làm hỏng cả app
          )
        )
    ).then((files) => {
      const map = new Map();
      for (const f of files) for (const [k, v] of Object.entries(f || {})) map.set(k.trim().toLowerCase(), v);
      enrich = map;
      return enrich;
    });
  }
  return enrichLoading;
}

const asList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : []);

// Cụm đi kèm lưu dạng "meet a deadline | kịp hạn chót" (phần nghĩa là tùy chọn)
export const parseCol = (s) => {
  const i = s.indexOf("|");
  return i < 0 ? { en: s.trim(), vi: "" } : { en: s.slice(0, i).trim(), vi: s.slice(i + 1).trim() };
};

// { col: [{en, vi}], ex: [câu ví dụ thêm] } — luôn trả về mảng (có thể rỗng)
export function enrichOf(w) {
  const e = enrich.get(String(w?.word || "").trim().toLowerCase());
  return { col: asList(e?.col).map(parseCol).filter((c) => c.en), ex: asList(e?.ex) };
}

// Mọi câu ví dụ của từ: câu gốc trước, rồi các câu thêm (bỏ câu trùng)
export function examplesOf(w) {
  const all = [w?.example, ...enrichOf(w).ex].filter(Boolean);
  return [...new Set(all)];
}

// Câu ví dụ thay đổi theo số lần đã nhớ liên tiếp, để mỗi lần ôn thấy từ trong một ngữ cảnh khác
export function pickExample(w, card) {
  const all = examplesOf(w);
  return all.length ? all[(card?.reps || 0) % all.length] : "";
}

/* ---------- Họ từ ---------- */
// Gom theo 5 chữ cái đầu rồi so sameFamily trong từng nhóm (tránh so cả 4.000 × 4.000 cặp).
let famIndex = null;
let famSource = null;

const single = (w) => w && typeof w.word === "string" && !/[\s()/]/.test(w.word.trim());

function buildIndex(words) {
  const buckets = new Map();
  for (const w of words) {
    if (!single(w)) continue;
    const k = w.word.trim().toLowerCase().slice(0, 5);
    if (k.length < 5) continue;
    (buckets.get(k) || buckets.set(k, []).get(k)).push(w);
  }
  return buckets;
}

// Các từ cùng họ với w trong `words` (không gồm chính w), tối đa `max`, từ phổ biến trước.
export function familyOf(w, words, max = 5) {
  if (!single(w)) return [];
  const key = w.word.trim().toLowerCase();
  if (key.length < 5) return [];
  if (famSource !== words) {
    famIndex = buildIndex(words);
    famSource = words;
  }
  return (famIndex.get(key.slice(0, 5)) || [])
    .filter((x) => x.id !== w.id && sameFamily(key, x.word.trim()))
    .sort((a, b) => (b.z || 0) - (a.z || 0))
    .slice(0, max);
}
