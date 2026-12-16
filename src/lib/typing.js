// Chấm từ người học tự gõ (Việt → Anh, Điền câu). Hàm thuần, dễ kiểm thử.

// Khóa so sánh: bỏ dấu, hoa/thường, dấu câu, gạch nối và khoảng trắng (make up = make-up, résumé = resume)
const keyOf = (s) =>
  String(s || "")
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

// Các cách viết được chấp nhận của một mục trong kho từ:
//   "approve (of)" → approve / approve of · "actor, actress" → một trong hai
//   "in favour/favor (of)" → cả hai chính tả · "born: be born" → phần trước hoặc sau dấu hai chấm
export function acceptedKeys(word) {
  let list = String(word || "").split(":");
  const expand = (fn) => (list = list.flatMap(fn));
  expand((s) => (s.includes(",") && !s.includes("-") ? s.split(",") : [s]));
  expand((s) => {
    const m = /([^\s/]+)\/([^\s/]+)/.exec(s);
    return m ? [s.replace(m[0], m[1]), s.replace(m[0], m[2])] : [s];
  });
  expand((s) => [s, s.replace(/\([^)]*\)/g, " ")]);
  expand((s) => [s, s.replace(/\b(sb|sth)\b/gi, " ")]);
  return new Set(list.map(keyOf).filter(Boolean));
}

// Số lỗi gõ giữa hai chuỗi (thêm / thiếu / sai một chữ, hoặc đảo hai chữ liền nhau đều tính 1)
export function typoDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

const allowedTypos = (len) => (len >= 9 ? 2 : len >= 5 ? 1 : 0);

// shown: dạng từ đúng trong câu (chế độ Điền câu, vd. "abandoned"); không có thì chỉ so với từ gốc.
// Kết quả: "exact" đúng · "form" đúng từ nhưng sai dạng trong câu · "close" sai chính tả nhẹ · "wrong"
// Gõ nhầm sang một từ CÓ THẬT trong kho (adopt thay vì adapt) là sai, không phải lỗi gõ.
export function gradeTyped(value, { word, shown, words = [] }) {
  const v = keyOf(value);
  if (!v) return "wrong";
  const base = acceptedKeys(word);
  if (shown ? v === keyOf(shown) : base.has(v)) return "exact";
  if (base.has(v)) return "form";
  const targets = shown ? [keyOf(shown), ...base] : [...base];
  if (!targets.some((t) => typoDistance(v, t) <= allowedTypos(t.length))) return "wrong";
  return words.some((w) => acceptedKeys(w.word).has(v)) ? "wrong" : "close";
}

// Mức chấm gợi ý cho từng kết quả (người học vẫn đổi được)
export const suggestedRating = (grade) => (grade === "wrong" || grade === "blank" ? "again" : "good");
