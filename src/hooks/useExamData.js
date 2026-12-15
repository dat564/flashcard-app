import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as store from "../lib/examStore";
import { normalizeSet, parseExamText } from "../lib/examSchema";
import { applyMistakes } from "../lib/examEngine";

const builtinLoaders = import.meta.glob("../data/exam/*.json");
const MAX_ATTEMPTS = 400;

// Thêm các lượt làm bài vào lịch sử + danh sách câu sai. Hàm thuần: áp lại được lên dữ liệu vừa tải về.
export const applyRuns = (base, runs) =>
  runs.reduce(
    (acc, r) => ({
      attempts: [...acc.attempts, r.attempt].slice(-MAX_ATTEMPTS),
      mistakes: applyMistakes(acc.mistakes, r.units, r.answers, r.attempt.t),
    }),
    { attempts: base.attempts, mistakes: base.mistakes }
  );

// Đề dựng sẵn (src/data/exam/*.json) + đề người dùng nhập + lịch sử làm bài + câu sai.
// Chỉ nạp khi mở tab Luyện thi lần đầu.
export function useExamData(enabled = true) {
  const [s, setS] = useState({ ready: false, loaded: false, builtin: [], imported: [], attempts: [], mistakes: {} });
  const ref = useRef(s);
  ref.current = s;
  // Lượt làm bài khi CHƯA tải được lịch sử từ máy chủ. Lúc đó không được lưu ngay, vì bản lưu là cả danh sách
  // nên sẽ ghi đè mất lịch sử cũ; phải tải về trước rồi áp các lượt này lên.
  const waiting = useRef([]);
  const syncing = useRef(null);

  // Cập nhật ref ngay để hai lượt ghi liền nhau không dùng dữ liệu cũ
  const commit = useCallback((patch) => {
    ref.current = { ...ref.current, ...patch };
    setS(ref.current);
  }, []);

  // Bảo đảm đã có dữ liệu từ máy chủ; trả về false nếu vẫn chưa tải được
  const ensureLoaded = useCallback(() => {
    if (ref.current.loaded) return Promise.resolve(true);
    if (!syncing.current)
      syncing.current = (async () => {
        try {
          const data = await store.loadExamData();
          const runs = waiting.current;
          waiting.current = [];
          const merged = applyRuns(data, runs);
          const remote = data.sets.filter((x) => x.source !== "builtin");
          const have = new Set(remote.map((x) => x.id));
          commit({
            loaded: true,
            ...merged,
            imported: [...remote, ...ref.current.imported.filter((x) => !have.has(x.id))],
          });
          if (runs.length) await Promise.all([store.saveAttempts(merged.attempts), store.saveMistakes(merged.mistakes)]);
          return true;
        } catch {
          return false;
        } finally {
          syncing.current = null;
        }
      })();
    return syncing.current;
  }, [commit]);

  useEffect(() => {
    if (!enabled || s.ready) return;
    let off = false;
    (async () => {
      const builtin = [];
      for (const [path, load] of Object.entries(builtinLoaders).sort()) {
        try {
          const m = await load();
          const id = path.split("/").pop().replace(/\.json$/, "");
          const r = normalizeSet(m.default || m, { fixedId: id, source: "builtin" });
          if (r.set) builtin.push(r.set);
        } catch {
          /* bỏ qua file đề lỗi */
        }
      }
      if (off) return;
      await ensureLoaded(); // lỗi mạng: vẫn cho làm đề dựng sẵn, sẽ tải lại sau
      if (!off) commit({ ready: true, builtin });
    })();
    return () => {
      off = true;
    };
  }, [enabled, s.ready, ensureLoaded, commit]);

  // Chưa tải được lịch sử: thử lại khi quay lại tab Luyện thi hoặc khi có mạng
  useEffect(() => {
    if (!enabled || !s.ready || s.loaded) return undefined;
    ensureLoaded();
    window.addEventListener("online", ensureLoaded);
    return () => window.removeEventListener("online", ensureLoaded);
  }, [enabled, s.ready, s.loaded, ensureLoaded]);

  const sets = useMemo(() => [...s.builtin, ...s.imported], [s.builtin, s.imported]);
  const units = useMemo(
    () => sets.flatMap((set) => set.units.map((u) => ({ ...u, setId: set.id, setTitle: set.title }))),
    [sets]
  );

  // Nhập từ nội dung file; trả về { ok, set, errors, warnings }
  const importText = useCallback(async (text, filename) => {
    const r = parseExamText(text, filename);
    if (!r.set) return { ok: false, errors: r.errors, warnings: r.warnings };
    await store.saveSet(r.set);
    commit({ imported: [...ref.current.imported, r.set] });
    return { ok: true, set: r.set, errors: r.errors, warnings: r.warnings };
  }, [commit]);

  const removeSet = useCallback(async (id) => {
    await store.deleteSet(id);
    commit({ imported: ref.current.imported.filter((x) => x.id !== id) });
  }, [commit]);

  // Ghi lại một lần làm bài và cập nhật danh sách câu sai
  const record = useCallback(async (attempt, doneUnits, answers) => {
    const run = { attempt, units: doneUnits, answers };
    const next = applyRuns(ref.current, [run]);
    const { loaded } = ref.current;
    commit(next);
    if (!loaded) {
      waiting.current.push(run);
      await ensureLoaded();
      return;
    }
    await Promise.all([store.saveAttempts(next.attempts), store.saveMistakes(next.mistakes)]);
  }, [commit, ensureLoaded]);

  const exportBackup = useCallback(() => store.exportExamBackup(), []);
  const importBackup = useCallback(async (obj) => {
    if (obj?.format !== "toeic-recall-exam-backup") throw new Error("Đây không phải file sao lưu luyện thi.");
    if (!(await ensureLoaded())) throw new Error("Chưa tải được dữ liệu luyện thi từ máy chủ. Kiểm tra mạng rồi thử lại.");
    const cur = ref.current;
    const merged = store.mergeExamBackup(
      { sets: cur.imported, attempts: cur.attempts, mistakes: cur.mistakes },
      obj
    );
    for (const set of merged.sets) await store.saveSet(set);
    await Promise.all([store.saveAttempts(merged.attempts), store.saveMistakes(merged.mistakes)]);
    commit({ imported: merged.sets, attempts: merged.attempts, mistakes: merged.mistakes });
  }, [commit, ensureLoaded]);

  return { ...s, sets, units, importText, removeSet, record, exportBackup, importBackup };
}
