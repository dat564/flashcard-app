// Lưu tiến độ ngay trên trình duyệt (localStorage). Cùng API với storageCloud.js.
// Dùng khi AUTH_ENABLED = false. Dữ liệu này tách biệt với dữ liệu trên tài khoản.
const KEY_P = "toeic-recall-local-progress-v1";
const KEY_R = "toeic-recall-local-reviews-v1";

let reviews = null;
let timer = 0;
let lastError = null;

const read = (k, d) => {
  try {
    const v = JSON.parse(localStorage.getItem(k));
    return v ?? d;
  } catch {
    return d;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    lastError = null;
  } catch (e) {
    lastError = e; // đầy bộ nhớ
  }
};
const reviewRow = (r) => ({
  c: String(r.c ?? r.wordId ?? ""),
  t: Number(r.t ?? r.ts),
  g: r.g,
  ...(r.n === 0 || r.n === 1 ? { n: r.n } : {}),
});
const key = (r) => `${r.c}:${r.t}`;
const list = () => (reviews ||= read(KEY_R, []));
const flush = () => {
  clearTimeout(timer);
  timer = 0;
  if (reviews) write(KEY_R, reviews);
};
const later = () => {
  clearTimeout(timer);
  timer = setTimeout(flush, 600);
};

export async function initStorage() {
  return "local";
}
export const loadProgress = () => read(KEY_P, null);
export const saveProgress = (p) => {
  write(KEY_P, p);
  return Promise.resolve();
};
export const storageInfo = () => ({
  backend: "local",
  lastError: lastError ? String(lastError.message || lastError) : null,
});

export async function logReview(entry) {
  list().push(reviewRow(entry));
  later();
}
export async function removeReview(c, t) {
  const k = `${c}:${t}`;
  reviews = list().filter((r) => key(r) !== k);
  later();
}
export async function getReviews() {
  return [...list()].sort((a, b) => a.t - b.t);
}
export async function importReviews(arr) {
  const have = new Set(list().map(key));
  let added = 0;
  for (const raw of Array.isArray(arr) ? arr : []) {
    if (!raw) continue;
    const r = reviewRow(raw);
    if (!r.c || !Number.isFinite(r.t) || (r.g !== 1 && r.g !== 3)) continue;
    if (have.has(key(r))) continue;
    have.add(key(r));
    reviews.push(r);
    added++;
  }
  if (added) later();
  return added;
}
export async function clearReviews() {
  reviews = [];
  flush();
}
export function __resetStorageForTests() {
  reviews = null;
  clearTimeout(timer);
  localStorage.removeItem(KEY_P);
  localStorage.removeItem(KEY_R);
}

if (typeof window !== "undefined")
  window.addEventListener("pagehide", flush);
