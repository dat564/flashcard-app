import { useEffect, useRef, useState } from "react";
import { words } from "../../lib/words";
import {
  buildFamilyItems,
  buildPosItems,
  POS_IDS,
  POS_LABEL,
} from "../../lib/pos";
import {
  BookOpen,
  Check,
  Gauge,
  ListChecks,
  Palette,
  Search,
  Activity,
  Tag,
} from "lucide-react";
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
const TYPES = [
  {
    p: "n",
    name: "Danh từ",
    Icon: Tag,
    role: "Tên người, vật, việc",
    ex: ["The ", "decision", " is final."],
    tip: "Đứng sau a / the / my / this",
  },
  {
    p: "v",
    name: "Động từ",
    Icon: Activity,
    role: "Hành động, trạng thái",
    ex: ["We will ", "present", " the plan."],
    tip: "Đứng sau chủ ngữ, will, can, to",
  },
  {
    p: "adj",
    name: "Tính từ",
    Icon: Palette,
    role: "Miêu tả danh từ",
    ex: ["She is ", "responsible", " for sales."],
    tip: "Đứng sau be, hoặc trước danh từ",
  },
  {
    p: "adv",
    name: "Trạng từ",
    Icon: Gauge,
    role: "Bổ nghĩa động/tính từ, cả câu",
    ex: ["It is ", "widely", " used."],
    tip: "Thường có đuôi -ly",
  },
];
const STEPS = [
  ["Nhìn trước và sau chỗ trống", "Đừng dịch vội."],
  ["Gạch đáp án sai loại từ", "Đa số câu xong ở bước này."],
  ["Còn nhiều đáp án cùng loại?", "Lúc đó mới dựa vào nghĩa."],
];
const FRAMES = [
  {
    pre: "the / a / my / this",
    slot: ["n"],
    ex: "the **decision**",
    note: "Nếu sau còn danh từ nữa thì là tính từ: a **new** plan",
  },
  {
    pre: "will / can / should / must / to",
    slot: ["v"],
    ex: "will **present** the report",
  },
  { pre: "is / are / was / be", slot: ["adj"], ex: "is **responsible** for" },
  {
    pre: "is / are",
    slot: ["adv"],
    post: "V-ed / V-ing",
    ex: "is **widely** used",
  },
  {
    pre: "of / in / for / by",
    slot: ["n"],
    ex: "for **registration**",
    note: "Cũng có thể là V-ing",
  },
  {
    pre: "very / more / so / too",
    slot: ["adj", "adv"],
    ex: "very **quickly**",
  },
  {
    pre: "chủ ngữ",
    slot: ["v"],
    post: "tân ngữ",
    ex: "The team **improved** sales",
  },
  {
    pre: "đầu / cuối câu, có dấu phẩy",
    slot: ["adv"],
    ex: "**Unfortunately**, it is out of stock",
  },
];
const SUFFIX_ROWS = [
  {
    p: "n",
    sf: [
      "-tion",
      "-sion",
      "-ment",
      "-ness",
      "-ity",
      "-ance",
      "-ence",
      "-ship",
      "-er/-or",
    ],
    ex: "registration · payment",
  },
  {
    p: "v",
    sf: ["-ize", "-ify", "-ate", "-en", "en-"],
    ex: "organize · enable",
  },
  {
    p: "adj",
    sf: ["-ful", "-ous", "-ive", "-able", "-less", "-al", "-ic", "-ant/-ent"],
    ex: "useful · reliable",
  },
  { p: "adv", sf: ["-ly"], ex: "quickly · carefully" },
];
const PAIRS = [
  {
    title: "Họ từ success",
    items: [
      ["success", "n"],
      ["succeed", "v"],
      ["successful", "adj"],
      ["successfully", "adv"],
    ],
  },
  {
    title: "economic ≠ economical",
    items: [
      ["economic", "thuộc kinh tế"],
      ["economical", "tiết kiệm"],
    ],
  },
  {
    title: "considerable ≠ considerate",
    items: [
      ["considerable", "đáng kể"],
      ["considerate", "chu đáo"],
    ],
  },
  {
    title: "Dễ nhầm 3 từ",
    items: [
      ["respectful", "kính trọng"],
      ["respective", "tương ứng"],
      ["respectable", "đáng kính"],
    ],
  },
  {
    title: "dependent ≠ dependant",
    items: [
      ["dependent", "phụ thuộc (adj)"],
      ["dependant", "người phụ thuộc (n)"],
    ],
  },
];

const Hl = ({ text }) =>
  text
    .split("**")
    .map((s, i) =>
      i % 2 ? <mark key={i}>{s}</mark> : <span key={i}>{s}</span>
    );

const LESSON_TABS = [
  ["types", "Loại từ"],
  ["frames", "Vị trí"],
  ["suffix", "Đuôi từ"],
  ["pairs", "Dễ nhầm"],
];

function Lesson({ onBack }) {
  const [t, setT] = useState("types");
  return (
    <section className="page pos-page ls">
      <button className="link-btn" onClick={onBack}>
        ← Về Từ loại
      </button>
      <h1>Cẩm nang từ loại</h1>

      <div className="ls-tabs" role="tablist">
        {LESSON_TABS.map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={t === k}
            className={t === k ? "on" : ""}
            onClick={() => setT(k)}
          >
            {label}
          </button>
        ))}
      </div>

      {t === "types" && (
        <>
          <div className="ls-types">
            {TYPES.map(({ p, name, Icon, role, ex, tip }) => (
              <div className={`ls-type p-${p}`} key={p}>
                <span className="ls-ico">
                  <Icon size={22} />
                </span>
                <b>{name}</b>
                <small>{role}</small>
                <p>
                  {ex[0]}
                  <mark>{ex[1]}</mark>
                  {ex[2]}
                </p>
                <em>{tip}</em>
              </div>
            ))}
          </div>
          <div className="ls-steps">
            <h3>Làm câu điền từ trong 3 bước</h3>
            {STEPS.map(([title, d], i) => (
              <div className="ls-step" key={title}>
                <span className="ls-num">{i + 1}</span>
                <div>
                  <b>{title}</b>
                  <small>{d}</small>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {t === "frames" && (
        <div className="ls-frames">
          <p className="muted">Ô màu là loại từ cần điền vào chỗ trống.</p>
          {FRAMES.map((f) => (
            <div className="ls-frame" key={f.pre + f.slot.join()}>
              <div className="ls-flow">
                <span className="ls-chip gray">{f.pre}</span>
                <span className="ls-arrow">＋</span>
                {f.slot.map((p, i) => (
                  <span key={p} className={`ls-chip slot p-${p}`}>
                    {i > 0 && "/ "}
                    {POS_LABEL[p]}
                  </span>
                ))}
                {f.post && (
                  <>
                    <span className="ls-arrow">＋</span>
                    <span className="ls-chip gray">{f.post}</span>
                  </>
                )}
              </div>
              <div className="ls-ex">
                <Hl text={f.ex} />
              </div>
              {f.note && <small className="muted">{f.note}</small>}
            </div>
          ))}
        </div>
      )}

      {t === "suffix" && (
        <>
          <div className="ls-suffixes">
            {SUFFIX_ROWS.map((r) => (
              <div className={`ls-suf p-${r.p}`} key={r.p}>
                <b>{POS_LABEL[r.p]}</b>
                <div className="ls-pills">
                  {r.sf.map((s) => (
                    <span key={s}>{s}</span>
                  ))}
                </div>
                <small>{r.ex}</small>
              </div>
            ))}
          </div>
          <div className="ls-warn">
            <b>Ngoại lệ hay bẫy</b>
            <p>
              Đuôi -ly nhưng là <u>tính từ</u>: <span>friendly</span>{" "}
              <span>daily</span> <span>likely</span> <span>costly</span>
            </p>
            <p>
              Vừa tính từ vừa trạng từ: <span>fast</span> <span>hard</span>{" "}
              <span>late</span> <span>early</span>
            </p>
          </div>
        </>
      )}

      {t === "pairs" && (
        <div className="ls-pairs">
          {PAIRS.map((g) => (
            <div className="ls-pair" key={g.title}>
              <b>{g.title}</b>
              <div className="ls-pair-items">
                {g.items.map(([w, m]) => (
                  <div key={w} className={POS_IDS.includes(m) ? `p-${m}` : ""}>
                    <strong>{w}</strong>
                    <small>{POS_IDS.includes(m) ? POS_LABEL[m] : m}</small>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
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
    const items =
      mode === "family"
        ? buildFamilyItems(words, 10)
        : buildPosItems(words, 10);
    if (!items.length) return setMsg("Chưa tạo được câu hỏi.");
    setMsg("");
    setQuiz({ mode, items, i: 0, picked: null, score: 0, wrong: [] });
    setView("quiz");
  };

  const pick = (k) => {
    if (!quiz || quiz.picked != null) return;
    const it = quiz.items[quiz.i];
    const ok = k === it.answerIdx;
    setQuiz((q) => ({
      ...q,
      picked: k,
      score: q.score + (ok ? 1 : 0),
      wrong: ok ? q.wrong : [...q.wrong, it],
    }));
    setStats((s) => {
      const cur = s[it.apos] || [0, 0];
      const n = { ...s, [it.apos]: [cur[0] + (ok ? 1 : 0), cur[1] + 1] };
      saveStats(n);
      return n;
    });
    const today = todayKey();
    setProgress((p) => {
      const st = { ...(p.stats || {}) };
      const day = {
        ...(st[today] || { reviewed: 0, correct: 0, newLearned: 0 }),
      };
      day.practiced = (day.practiced || 0) + 1;
      st[today] = day;
      return { ...p, stats: st };
    });
    if (speech?.autoSpeak) speech.speak(it.w.word);
  };
  const next = () =>
    setQuiz((q) =>
      q.i + 1 >= q.items.length
        ? { ...q, done: true }
        : { ...q, i: q.i + 1, picked: null }
    );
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
    } else if (
      e.key === "Enter" ||
      e.code === "Space" ||
      e.key === "ArrowRight"
    ) {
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
            <i
              style={{
                width: `${Math.round((quiz.i / quiz.items.length) * 100)}%`,
              }}
            />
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
          <span className="q-tag">
            {it.kind === "family" ? "Chọn đúng dạng từ" : "Đoán từ loại"}
          </span>
          {it.kind === "family" ? (
            <p className="q-sent">
              {it.before}
              <span className={`blank ${answered ? "filled" : ""}`}>
                {answered ? it.answer : "\u00a0"}
              </span>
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
              const state = !answered
                ? ""
                : k === it.answerIdx
                ? "right"
                : k === quiz.picked
                ? "wrong"
                : "dim";
              return (
                <button
                  key={k}
                  className={`opt ${state}`}
                  onClick={() => pick(k)}
                  disabled={answered}
                >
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
        Phần lớn câu Part 5 chỉ cần nhìn vị trí chỗ trống để biết cần danh từ,
        động từ, tính từ hay trạng từ. Luyện ở đây bằng chính các từ trong kho
        của bạn.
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
            <small>
              Cùng một họ từ: success / successful / successfully / succeed.
            </small>
          </span>
        </button>
        <button className="pos-mode" onClick={() => start("identify")}>
          <Search size={24} />
          <span>
            <b>Đoán từ loại trong câu</b>
            <small>
              Một từ được tô sáng, bạn chọn loại từ rồi xem manh mối vị trí và
              hậu tố.
            </small>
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
        <p className="muted">
          Loại nào thấp nhất là loại bạn nên luyện thêm. Số trong ngoặc là số
          câu đã làm.
        </p>
      </div>
    </section>
  );
}
