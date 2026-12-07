// Luyện từ loại (danh từ / động từ / tính từ / trạng từ) từ chính kho từ của app.
//  - "family": chọn đúng DẠNG TỪ trong họ từ (success / successful / successfully...), kiểu Part 5
//  - "identify": đoán loại từ của một từ trong câu ví dụ
// Câu hỏi chỉ dùng các từ có ĐÚNG MỘT loại từ (n / v / adj / adv) để đáp án không bị mơ hồ.
import { shuffle } from "./utils";
import { makeBlank, sameFamily } from "./quiz";

export const POS_IDS = ["n", "v", "adj", "adv"];
export const POS_LABEL = { n: "Danh từ", v: "Động từ", adj: "Tính từ", adv: "Trạng từ" };
const CORE = new Set(POS_IDS);

const GENERIC = {
  n: "Chỗ trống cần danh từ: thường đứng sau mạo từ / tính từ / từ sở hữu, hoặc làm chủ ngữ, tân ngữ.",
  v: "Chỗ trống cần động từ: thường đứng sau chủ ngữ hoặc sau will / can / to.",
  adj: "Chỗ trống cần tính từ: bổ nghĩa cho danh từ đứng sau, hoặc đứng sau động từ be.",
  adv: "Chỗ trống cần trạng từ: bổ nghĩa cho động từ, tính từ hoặc cả câu.",
};

// "adj." → "adj"; "n., v." / "phr. v." / "adv., prep." → null (không dùng)
export function corePos(w) {
  const t = String(w?.pos || "")
    .toLowerCase()
    .split(/[,/]/)
    .map((s) => s.replace(/[.\s]/g, ""))
    .filter(Boolean);
  return t.length === 1 && CORE.has(t[0]) ? t[0] : null;
}

/* ---------- Đoán loại từ cần điền từ ngữ cảnh ---------- */
const S = (s) => new Set(s.split(" "));
const DET = S("a an the this that these those my your his her its our their some any each every no another");
const MODAL = S("will would can could may might must should shall to cannot");
const BE = S("is are was were be been being am");
const PREP = S(
  "of in on at for with by from about during after before into through between among without within under over across against toward towards"
);
const INTENS = S("very more most quite so too extremely really fairly rather highly");
const SUBJ = S("i you we they he she it");
const CONJ = S("and or but that which who whose for to");
const tok = (s) => s.toLowerCase().match(/[a-z']+/g) || [];

// Trả về { exp: các loại từ có thể điền (null = không rõ), text: lời giải thích vị trí }
export function analyze(before, after) {
  const b = tok(before);
  const a = tok(after);
  const p = b[b.length - 1] || "";
  const n = a[0] || "";
  const noNoun = !n || PREP.has(n) || BE.has(n) || MODAL.has(n) || CONJ.has(n);
  if (DET.has(p))
    return noNoun
      ? { exp: ["n"], text: `Sau "${p}" và không có danh từ theo sau nên cần danh từ.` }
      : { exp: ["adj", "n"], text: `Sau "${p}" và trước "${n}": vị trí của tính từ (hoặc danh từ ghép).` };
  if (MODAL.has(p)) return { exp: ["v"], text: `Sau "${p}" cần động từ nguyên mẫu.` };
  if (BE.has(p))
    return /(ed|en|ing)$/.test(n)
      ? { exp: ["adv"], text: `Giữa "${p}" và "${n}" cần trạng từ bổ nghĩa cho "${n}".` }
      : { exp: ["adj"], text: `Sau "${p}" (động từ be) cần tính từ.` };
  if (PREP.has(p))
    return { exp: noNoun ? ["n"] : ["n", "adj"], text: `Sau giới từ "${p}" cần danh từ (hoặc V-ing).` };
  if (INTENS.has(p)) return { exp: ["adj", "adv"], text: `Sau "${p}" cần tính từ hoặc trạng từ.` };
  if (SUBJ.has(p))
    return { exp: ["v", "adv"], text: `Sau chủ ngữ "${p}" cần động từ (hoặc trạng từ chen giữa chủ ngữ và động từ).` };
  if (p && DET.has(n)) return { exp: ["v"], text: `Trước "${n}" (tân ngữ) cần một động từ.` };
  return { exp: null, text: "" };
}

/* ---------- Gợi ý theo hậu tố ---------- */
const SUF = [
  [/(tion|sion|ment|ness|ity|ance|ence|ship|ism|ist|hood|age)$/, "n"],
  [/ly$/, "adv"],
  [/(ful|ous|ive|able|ible|less|ical|ic|al|ant|ent|ary|ish)$/, "adj"],
  [/(ize|ise|ify|ate)$/, "v"],
];
export function suffixHint(k, p) {
  for (const [re, sp] of SUF) {
    const m = re.exec(k);
    if (!m) continue;
    return sp === p
      ? `Hậu tố -${m[0]} thường là ${POS_LABEL[sp].toLowerCase()}.`
      : `Lưu ý: tận cùng -${m[0]} thường là ${POS_LABEL[sp].toLowerCase()}, nhưng "${k}" lại là ${POS_LABEL[p].toLowerCase()}.`;
  }
  return "";
}

/* ---------- Chọn đúng dạng từ (họ từ) ---------- */
let IDX = null;
let IDXN = -1;
function familyIndex(all) {
  if (IDX && IDXN === all.length) return IDX;
  const m = new Map();
  const seen = new Set();
  for (const w of all) {
    const k = (w.word || "").trim().toLowerCase();
    if (k.length < 4 || !/^[a-z]+$/.test(k) || seen.has(k)) continue;
    const p = corePos(w);
    if (!p) continue;
    seen.add(k);
    const key = k.slice(0, 4);
    if (!m.has(key)) m.set(key, []);
    m.get(key).push({ w, k, p });
  }
  IDX = m;
  IDXN = all.length;
  return m;
}
const cap = (s, up) => (up ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function buildFamilyItems(all, n = 10) {
  const idx = familyIndex(all);
  const out = [];
  for (const e of shuffle([...idx.values()].flat())) {
    const bucket = idx.get(e.k.slice(0, 4));
    const fam = bucket.filter((c) => c.p !== e.p && sameFamily(e.k, c.k));
    if (new Set(fam.map((c) => c.p)).size < 2) continue; // cần ít nhất 3 lựa chọn
    const bl = makeBlank(e.w);
    if (!bl || bl.kind !== "base") continue;
    const { exp, text } = analyze(bl.before, bl.after);
    if (exp && !exp.includes(e.p)) continue; // ngữ cảnh mâu thuẫn dữ liệu → bỏ cho chắc
    const sent = (bl.before + bl.after).toLowerCase();
    const byPos = new Map();
    for (const c of shuffle(fam)) {
      if (byPos.has(c.p) || (exp && exp.includes(c.p)) || sent.includes(c.k)) continue;
      byPos.set(c.p, c); // loại các dạng cũng có thể đúng ngữ pháp → câu hỏi không bị 2 đáp án
    }
    if (byPos.size < 2) continue;
    const up = /^[A-Z]/.test(bl.shown);
    const forms = [{ t: bl.shown, p: e.p }, ...[...byPos.values()].slice(0, 3).map((d) => ({ t: cap(d.k, up), p: d.p }))];
    const options = shuffle(forms.map((f) => f.t));
    out.push({
      id: `f${e.w.id}`,
      kind: "family",
      w: e.w,
      before: bl.before,
      after: bl.after,
      answer: bl.shown,
      options,
      answerIdx: options.indexOf(bl.shown),
      apos: e.p,
      explain: [
        `Đáp án: ${bl.shown} — ${POS_LABEL[e.p].toLowerCase()}.`,
        text || GENERIC[e.p],
        `Họ từ: ${forms.map((f) => `${f.t} (${f.p})`).join(" · ")}.`,
        `${e.w.word}: ${e.w.meaning}`,
      ],
    });
    if (out.length >= n) break;
  }
  return out;
}

/* ---------- Đoán loại từ trong câu ---------- */
export function buildPosItems(all, n = 10) {
  const g = { n: [], v: [], adj: [], adv: [] };
  for (const w of shuffle(all)) {
    const p = corePos(w);
    const k = (w.word || "").trim().toLowerCase();
    if (!p || g[p].length >= n || !/^[a-z]+$/.test(k)) continue;
    const bl = makeBlank(w);
    if (!bl || bl.kind !== "base") continue;
    const { exp, text } = analyze(bl.before, bl.after);
    if (exp && !exp.includes(p)) continue;
    g[p].push({ w, bl, p, text, k });
    if (POS_IDS.every((x) => g[x].length >= n)) break;
  }
  const picked = [];
  for (let r = 0; picked.length < n && POS_IDS.some((p) => g[p][r]); r++)
    for (const p of POS_IDS) if (g[p][r] && picked.length < n) picked.push(g[p][r]);
  const options = POS_IDS.map((p) => `${POS_LABEL[p]} (${p})`);
  return shuffle(picked).map(({ w, bl, p, text, k }) => ({
    id: `p${w.id}`,
    kind: "identify",
    w,
    before: bl.before,
    after: bl.after,
    shown: bl.shown,
    options,
    answerIdx: POS_IDS.indexOf(p),
    apos: p,
    explain: [
      `“${bl.shown}” là ${POS_LABEL[p].toLowerCase()} (${p}).`,
      text ? `Manh mối vị trí: ${text}` : "",
      suffixHint(k, p),
      `${w.word}: ${w.meaning}`,
    ].filter(Boolean),
  }));
}
