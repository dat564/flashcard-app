// Đề do người dùng nhập + lịch sử làm bài + câu sai.
// AUTH_ENABLED = true: lưu theo tài khoản (bảng user_kv trên Supabase).
// AUTH_ENABLED = false: lưu trên trình duyệt (localStorage).
import { supabase } from "./supabaseClient";
import { AUTH_ENABLED } from "./authConfig";

const MAX_ATTEMPTS = 400;
const K_ATTEMPTS = "exam:attempts";
const K_MISTAKES = "exam:mistakes";
const K_SET = (id) => `exam:set:${id}`;
const LOCAL = "toeic-recall-local-exam-v1";

/* ---------- bản lưu trên trình duyệt ---------- */
const lread = () => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL)) || {};
  } catch {
    return {};
  }
};
const lput = async (key, data) => {
  const all = lread();
  all[key] = data;
  localStorage.setItem(LOCAL, JSON.stringify(all));
};
const ldel = async (key) => {
  const all = lread();
  delete all[key];
  localStorage.setItem(LOCAL, JSON.stringify(all));
};

/* ---------- bản lưu trên tài khoản ---------- */
async function uid() {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user?.id;
  if (!id) throw new Error("Chưa đăng nhập.");
  return id;
}
async function cput(key, data) {
  const user_id = await uid();
  const { error } = await supabase
    .from("user_kv")
    .upsert({ user_id, key, data, updated_at: Date.now() }, { onConflict: "user_id,key" });
  if (error) throw error;
}
async function cdel(key) {
  const user_id = await uid();
  const { error } = await supabase.from("user_kv").delete().eq("user_id", user_id).eq("key", key);
  if (error) throw error;
}
const put = AUTH_ENABLED ? cput : lput;
const del = AUTH_ENABLED ? cdel : ldel;

export async function loadExamData() {
  let rows;
  if (AUTH_ENABLED) {
    const { data, error } = await supabase.from("user_kv").select("key,data").like("key", "exam:%");
    if (error) throw error;
    rows = data;
  } else {
    rows = Object.entries(lread()).map(([key, data]) => ({ key, data }));
  }
  const sets = [];
  let attempts = [];
  let mistakes = {};
  for (const r of rows) {
    if (r.key === K_ATTEMPTS) attempts = r.data || [];
    else if (r.key === K_MISTAKES) mistakes = r.data || {};
    else if (r.key.startsWith("exam:set:")) sets.push(r.data);
  }
  return { sets, attempts, mistakes };
}

export const saveSet = (set) => put(K_SET(set.id), set);
export const deleteSet = (id) => del(K_SET(id));
export const saveAttempts = (list) => put(K_ATTEMPTS, list.slice(-MAX_ATTEMPTS)).catch((e) => console.warn("Không lưu được lịch sử làm bài:", e));
export const saveMistakes = (map) => put(K_MISTAKES, map).catch((e) => console.warn("Không lưu được câu sai:", e));

export async function exportExamBackup() {
  const { sets, attempts, mistakes } = await loadExamData();
  return {
    format: "toeic-recall-exam-backup",
    version: 1,
    exportedAt: Date.now(),
    sets: sets.filter((s) => s.source !== "builtin"),
    attempts,
    mistakes,
  };
}

// Gộp (không ghi đè): đề trùng id giữ bản đang có; lần làm bài trùng thời điểm bị bỏ
export function mergeExamBackup(cur, b) {
  const sets = [...cur.sets];
  for (const s of b.sets || []) if (!sets.some((x) => x.id === s.id)) sets.push(s);
  const seen = new Set(cur.attempts.map((a) => a.t));
  const attempts = [...cur.attempts, ...(b.attempts || []).filter((a) => !seen.has(a.t))]
    .sort((x, y) => x.t - y.t)
    .slice(-MAX_ATTEMPTS);
  const mistakes = { ...(b.mistakes || {}), ...cur.mistakes };
  return { sets, attempts, mistakes };
}

export function closeExamStore() {}
