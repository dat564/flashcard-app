import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, ListChecks, Search } from "lucide-react";
import { words } from "../../lib/words";
import { buildFamilyItems, buildPosItems, POS_IDS, POS_LABEL } from "../../lib/pos";
import { unlockAudio } from "../../lib/audio";
import { todayKey } from "../../lib/utils";

const KEY = "toeic-recall-pos-stats-v1";
const readStats = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
};
const saveStats = (s) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* bỏ qua */
  }
};

const RULES = [
  ["a / an / the / my / his / this + ___", "Danh từ (hoặc tính từ nếu sau còn danh từ)", "the decision · a new plan"],
  ["will / can / should / must / to + ___", "Động từ nguyên mẫu", "will present the report"],
  ["is / are / was / be + ___", "Tính từ", "is responsible for"],
  ["is / are + ___ + V-ed / V-ing", "Trạng từ", "is widely used"],
  ["giới từ (of, in, for, by...) + ___", "Danh từ hoặc V-ing", "for registration"],
  ["very / more / so / too + ___", "Tính từ hoặc trạng từ", "very quickly"],
  ["chủ ngữ + ___ + tân ngữ", "Động từ", "The team improved sales"],
  ["đầu câu hoặc cuối câu, có dấu phẩy", "Trạng từ", "Unfortunately, the item is out of stock"],
];
const SUFFIXES = [
  ["Danh từ", "-tion, -sion, -ment, -ness, -ity, -ance/-ence, -ship, -ism, -ist, -er/-or (người)"],
  ["Động từ", "-ize/-ise, -ify, -ate, -en (widen), tiền tố en- (enable)"],
  ["Tính từ", "-ful, -ous, -ive, -able/-ible, -less, -al, -ic/-ical, -ant/-ent"],
  ["Trạng từ", "-ly (quickly). Ngoại lệ: friendly, daily, likely, costly là TÍNH từ; fast, hard, late, early vừa tính từ vừa trạng từ"],
];
const CONFUSING = [
  "economic (thuộc kinh tế) / economical (tiết kiệm)",
  "considerable (đáng kể) / considerate (chu đáo)",
  "respectful (kính trọng) / respective (tương ứng) / respectable (đáng kính)",
  "dependent (phụ thuộc, tính từ) / dependant (người phụ thuộc, danh từ)",
  "success (n) / succeed (v) / successful (adj) / successfully (adv)",
];

function Lesson({ onBack }) {
  return (
    <section className="page pos-page">
      <button className="link-btn" onClick={onBack}>
        ← Về Từ loại
      </button>
      <h1>Cẩm nang từ loại</h1>
      <div className="panel pos-lesson">
        <h3>Quy trình 3 bước với câu điền từ</h3>
        <ol>
          <li>Đừng dịch vội. Nhìn từ đứng ngay TRƯỚC và SAU chỗ trống để biết cần loại từ nào.</li>
          <li>Gạch các đáp án sai loại từ (đa số câu xong ở bước này).</li>
          <li>Còn nhiều đáp án cùng loại thì mới dựa vào nghĩa.</li>
        </ol>
        <h3>Vị trí điển hình</h3>
        {RULES.map(([pat, ans, ex]) => (
          <div className="pos-rule" key={pat}>
            <code>{pat}</code>
            <b>→ {ans}</b>
            <small>{ex}</small>
          </div>
        ))}
        <h3>Nhận biết qua hậu tố</h3>
        {SUFFIXES.map(([k, v]) => (
          <p key={k}>
            <b>{k}:</b> {v}
          </p>
        ))}
        <h3>Cặp dễ nhầm</h3>
        <ul>
          {CONFUSING.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function PosTab({ setProgress, speech }) {
  const [view, setView] = useState("home");
  const [quiz, setQuiz] = useState(null);
  const [stats, setStats] = useState(readStats);
  const [msg, setMsg] = useState("");

  const start = (mode) => {
    unlockAudio();
    const items = mode === "family" ? buildFamilyItems(words, 10) : buildPosItems(words, 10);
    if (!items.length) return setMsg("Chưa tạo được câu hỏi.");
    setMsg("");
    setQuiz({ mode, items, i: 0, picked: null, score: 0, wrong: [] });
    setView("quiz");
  };

  const pick = (k) => {
    if (!quiz || quiz.picked != null) return;
    const it = quiz.items[quiz.i];
    const ok = k === it.answerIdx;
    setQuiz((q) => ({ ...q, picked: k, score: q.score + (ok ? 1 : 0), wrong: ok ? q.wrong : [...q.wrong, it] }));
    setStats((s) => {
      const cur = s[it.apos] || [0, 0];
      const n = { ...s, [it.apos]: [cur[0] + (ok ? 1 : 0), cur[1] + 1] };
      saveStats(n);
      return n;
    });
    const today = todayKey();
    setProgress((p) => {
      const st = { ...(p.stats || {}) };
      const day = { ...(st[today] || { reviewed: 0, correct: 0, newLearned: 0 }) };
      day.practiced = (day.practiced || 0) + 1;
      st[today] = day;
      return { ...p, stats: st };
    });
    if (speech?.autoSpeak) speech.speak(it.w.word);
  };
  const next = () =>
    setQuiz((q) => (q.i + 1 >= q.items.length ? { ...q, done: true } : { ...q, i: q.i + 1, picked: null }));
  const exit = () => {
    setQuiz(null);
    setView("home");
  };

  const keyRef = useRef(null);
  keyRef.current = (e) => {
    if (view !== "quiz" || !quiz || quiz.done) return;
    if (quiz.picked == null) {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= quiz.items[quiz.i].options.length) pick(n - 1);
    } else if (e.key === "Enter" || e.code === "Space" || e.key === "ArrowRight") {
      e.preventDefault();
      next();
    }
  };
  useEffect(() => {
    const h = (e) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  if (view === "lesson") return <Lesson onBack={() => setView("home")} />;

  if (view === "quiz" && quiz?.done)
    return (
      <section className="page pos-page">
        <h1>
          {quiz.score}/{quiz.items.length} câu đúng
        </h1>
        {quiz.wrong.length > 0 ? (
          <div className="panel pos-lines">
            <h3>Xem lại các câu sai</h3>
            {quiz.wrong.map((it) => (
              <div className="q-wrong-item" key={it.id}>
                <div className="q-sent">
                  {it.before}
                  <b>{it.kind === "family" ? it.answer : it.shown}</b>
                  {it.after}
                </div>
                {it.explain.map((l, k) => (
                  <p key={k} className="muted">
                    {l}
                  </p>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">Tuyệt vời! Bạn làm đúng hết.</p>
        )}
        <div className="pos-actions">
          <button className="primary" onClick={() => start(quiz.mode)}>
            Làm lượt khác
          </button>
          <button className="link-btn" onClick={exit}>
            Về trang Từ loại
          </button>
        </div>
      </section>
    );

  if (view === "quiz" && quiz) {
    const it = quiz.items[quiz.i];
    const answered = quiz.picked != null;
    const ok = answered && quiz.picked === it.answerIdx;
    return (
      <section className="page pos-page">
        <div className="session-bar">
          <div className="track">
            <i style={{ width: `${Math.round((quiz.i / quiz.items.length) * 100)}%` }} />
          </div>
          <span className="count">
            {quiz.i + 1} / {quiz.items.length}
          </span>
          <span className="chip">{quiz.score} đúng</span>
          <button className="chip btn" onClick={exit}>
            Thoát
          </button>
        </div>
        <div className="q-card">
          <span className="q-tag">{it.kind === "family" ? "Chọn đúng dạng từ" : "Đoán từ loại"}</span>
          {it.kind === "family" ? (
            <p className="q-sent">
              {it.before}
              <span className={`blank ${answered ? "filled" : ""}`}>{answered ? it.answer : "\u00a0"}</span>
              {it.after}
            </p>
          ) : (
            <>
              <p className="q-sent">
                {it.before}
                <mark className="pos-hl">{it.shown}</mark>
                {it.after}
              </p>
              <p className="muted">Từ được tô sáng là loại từ gì?</p>
            </>
          )}
          <div className="q-opts">
            {it.options.map((o, k) => {
              const state = !answered ? "" : k === it.answerIdx ? "right" : k === quiz.picked ? "wrong" : "dim";
              return (
                <button key={k} className={`opt ${state}`} onClick={() => pick(k)} disabled={answered}>
                  <kbd>{k + 1}</kbd>
                  {o}
                </button>
              );
            })}
          </div>
          {answered && (
            <div className={`q-fb ${ok ? "ok" : "no"}`}>
              <b>{ok ? "Chính xác!" : "Chưa đúng."}</b>
              {it.explain.map((l, k) => (
                <div key={k}>{l}</div>
              ))}
            </div>
          )}
        </div>
        {answered && (
          <div className="pos-actions">
            <button className="primary q-next" onClick={next}>
              {quiz.i + 1 >= quiz.items.length ? "Xem kết quả" : "Câu tiếp"}
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="page pos-page">
      <h1>Luyện từ loại</h1>
      <p className="muted">
        Phần lớn câu Part 5 chỉ cần nhìn vị trí chỗ trống để biết cần danh từ, động từ, tính từ hay trạng từ.
        Luyện ở đây bằng chính các từ trong kho của bạn.
      </p>

      <div className="pos-modes">
        <button className="pos-mode" onClick={() => setView("lesson")}>
          <BookOpen size={24} />
          <span>
            <b>Cẩm nang vị trí &amp; hậu tố</b>
            <small>Đọc 2 phút trước khi luyện: từ loại nào đứng ở đâu.</small>
          </span>
        </button>
        <button className="pos-mode" onClick={() => start("family")}>
          <ListChecks size={24} />
          <span>
            <b>Chọn đúng dạng từ (kiểu Part 5)</b>
            <small>Cùng một họ từ: success / successful / successfully / succeed.</small>
          </span>
        </button>
        <button className="pos-mode" onClick={() => start("identify")}>
          <Search size={24} />
          <span>
            <b>Đoán từ loại trong câu</b>
            <small>Một từ được tô sáng, bạn chọn loại từ rồi xem manh mối vị trí và hậu tố.</small>
          </span>
        </button>
      </div>
      {msg && <p className="warn">{msg}</p>}

      <div className="panel">
        <h3>Độ chính xác theo loại từ</h3>
        {POS_IDS.map((p) => {
          const [c, t] = stats[p] || [0, 0];
          const a = t ? Math.round((c / t) * 100) : 0;
          return (
            <div className="ex-row" key={p}>
              <span>{POS_LABEL[p]}</span>
              <div className="ex-bar-mini">
                <i style={{ width: `${a}%` }} />
              </div>
              <b>{t ? `${a}% (${t})` : "—"}</b>
            </div>
          );
        })}
        <p className="muted">Loại nào thấp nhất là loại bạn nên luyện thêm. Số trong ngoặc là số câu đã làm.</p>
      </div>
    </section>
  );
}
