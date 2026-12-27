import {
  ChevronDown,
  ChevronRight,
  Globe,
  Library,
  Pencil,
  Plus,
  RotateCcw,
  Shuffle,
  Target,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import { PRACTICE_MAX } from "../../lib/constants";
import { words } from "../../lib/words";
import { priorityOf, PRIORITY_LABEL } from "../../lib/levels";
import { paceForExam } from "../../lib/plan";
import { paceText } from "../stats/ExamGoal";
import WeekStrip from "../WeekStrip";

export default function StartScreen({
  study,
  data,
  quizApi,
  deckId,
  chooseDeck,
  setTab,
  newLimit,
  streak,
  week,
  backupStale,
  settings,
  applyPace,
}) {
  const {
    lists,
    isMain,
    deck,
    todayStats,
    reviewCount,
    deferredCount,
    newPaused,
    dueQueue,
    newWords,
    remainingNew,
    deckLearned,
    practiceCount,
    hardIds,
    blankPool,
  } = data;
  const { lastIds, undo } = study;
  const nothingDue = dueQueue.length === 0;

  // Hôm nay có bao nhiêu từ mới ở từng nhóm ưu tiên TOEIC (kho chung), vd. "18 toeic ưu tiên · 2 hữu ích chung"
  const todayNew = newWords.slice(0, Math.max(0, Math.min(remainingNew, newWords.length)));
  const pCount = { 1: 0, 2: 0, 3: 0 };
  todayNew.forEach((w) => (pCount[priorityOf(w)] += 1));
  const todayNewBreakdown =
    todayNew.length > 0
      ? [1, 2, 3]
          .filter((p) => pCount[p] > 0)
          .map((p) => `${pCount[p]} ${PRIORITY_LABEL[p].toLowerCase().replace("toeic", "TOEIC")}`)
          .join(" · ")
      : "";
  // Nhịp học theo ngày thi
  const goalTier = settings?.goalTier === 2 ? 2 : 1;
  const pace = isMain
    ? paceForExam({ examDate: settings?.examDate, unseen: newWords, goalTier })
    : null;
  const paceN = pace ? Math.min(100, Math.max(5, pace.perDay)) : 0;

  const newCount = Math.min(remainingNew, newWords.length);
  const learnedPct = deck.length ? Math.round((deckLearned / deck.length) * 100) : 0;

  // Mở Thống kê & cài đặt và cuộn tới đúng nhóm (id đặt trong StatsTab)
  const openStats = (id) => {
    setTab("stats");
    setTimeout(() => document.getElementById(id)?.scrollIntoView?.(), 80);
  };

  // Các kiểu luyện tập: [khóa, biểu tượng, tên, mô tả, hành động]
  const practice = [
    nothingDue &&
      newWords.length > 0 && [
        "more",
        Plus,
        `Học thêm ${Math.min(newLimit, newWords.length)} từ mới`,
        "Được tính vào lịch ôn",
        () => study.startStudy("more"),
      ],
    blankPool.length > 0 && [
      "quiz",
      Pencil,
      "Điền từ vào câu",
      "Trắc nghiệm kiểu Part 5",
      quizApi.startQuiz,
    ],
    hardIds.length > 0 && [
      "hard",
      Target,
      `Ôn ${hardIds.length} từ khó`,
      "Những từ bạn hay quên",
      () => study.startStudy("hard"),
    ],
    lastIds.length > 0 && [
      "last",
      RotateCcw,
      "Học lại phiên vừa rồi",
      `${lastIds.length} thẻ`,
      () => study.startStudy("last"),
    ],
    practiceCount > 0 && [
      "learned",
      Shuffle,
      "Ôn ngẫu nhiên",
      `${Math.min(PRACTICE_MAX, practiceCount)} từ đã học`,
      () => study.startStudy("learned"),
    ],
    !isMain && [
      "all",
      Library,
      "Ôn lại cả danh sách",
      `${deck.length} từ`,
      () => study.startStudy("all"),
    ],
    isMain && [
      "map",
      Globe,
      "Bản đồ chinh phục",
      "Xem chủ đề nào còn yếu",
      () => openStats("s-progress"),
    ],
  ].filter(Boolean);

  return (
    <div className="desk">
      <header className="desk-head">
        <h1>{nothingDue ? "Hôm nay bạn đã xong" : "Sẵn sàng học chưa?"}</h1>
        <div className="deck-select">
          <select
            aria-label="Chọn bộ từ"
            value={deckId}
            onChange={(e) =>
              e.target.value === "__add__"
                ? setTab("mine")
                : chooseDeck(e.target.value)
            }
          >
            <option value="main">Kho chung · {words.length} từ</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} · {l.words.length} từ
              </option>
            ))}
            <option value="__add__">＋ Thêm danh sách mới…</option>
          </select>
          <ChevronDown size={18} />
        </div>
      </header>

      <div className="desk-grid">
        <div className="desk-col">
          <div className="today-card">
            <div className="today-top">
              {nothingDue ? (
                <p className="today-done">
                  Không còn thẻ nào cần ôn hôm nay. Mai quay lại ôn tiếp, hoặc học thêm ở mục Luyện tập bên dưới.
                </p>
              ) : (
                <>
                  <div className="hero-nums">
                    <div>
                      <strong>{reviewCount}</strong>
                      <span>thẻ đến hạn</span>
                    </div>
                    <div>
                      <strong>{newCount}</strong>
                      <span>từ mới</span>
                    </div>
                  </div>
                  <button className="primary" onClick={() => study.startStudy()}>
                    Bắt đầu học
                  </button>
                </>
              )}
            </div>
            {deferredCount > 0 && (
              <p>Còn {deferredCount} thẻ đến hạn được để sang ngày mai (giới hạn ôn mỗi ngày).</p>
            )}
            {newPaused && (
              <p>Đang tạm dừng từ mới vì thẻ ôn đang dồn nhiều. Ôn bớt rồi từ mới sẽ tự bật lại.</p>
            )}
            {isMain && todayNewBreakdown && <p>Từ mới hôm nay: {todayNewBreakdown}</p>}
            {undo && (
              <p>
                <button className="link-btn" onClick={study.undoLast}>
                  <Undo2 size={14} /> Hoàn tác thẻ vừa rồi
                </button>
              </p>
            )}
            <div className="today-prog">
              <div>
                <span>
                  Đã làm quen <b>{deckLearned}</b>/{deck.length} từ
                </span>
                <span>
                  Đã ôn hôm nay: <b>{todayStats.reviewed || 0}</b>
                </span>
              </div>
              <div className="track">
                <i style={{ width: `${learnedPct}%` }} />
              </div>
            </div>
          </div>

          {practice.length > 0 && (
            <div>
              <h2>Luyện tập</h2>
              <div className="plist">
                {practice.map(([key, Icon, label, desc, onClick]) => (
                  <button key={key} onClick={onClick}>
                    <Icon size={20} />
                    <span>
                      <b>{label}</b>
                      <small>{desc}</small>
                    </span>
                    <ChevronRight size={18} />
                  </button>
                ))}
              </div>
              <p className="desk-note">
                Học thêm từ mới được tính vào lịch ôn; các kiểu ôn lại thẻ ở đây chỉ để luyện, không đổi lịch.
              </p>
            </div>
          )}
        </div>

        <aside className="desk-col">
          {week && <WeekStrip week={week} streak={streak.cur} />}
          {isMain && (
            <div className="plan">
              <b>Kế hoạch thi</b>
              {pace && pace.status !== "past" ? (
                <>
                  {paceText(pace, goalTier)}
                  {pace.perDay > 0 && paceN !== newLimit && applyPace && (
                    <div>
                      <button className="link-btn" onClick={() => applyPace(paceN)}>
                        Đặt {paceN} từ mới/ngày
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  Đặt ngày thi để app tính số từ mới nên học mỗi ngày.
                  <div>
                    <button className="link-btn" onClick={() => openStats("s-plan")}>
                      Đặt ngày thi
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          {backupStale && (
            <button className="backup-nag" onClick={() => openStats("s-data")}>
              <TriangleAlert size={18} />
              Bạn chưa sao lưu tiến độ trong 7 ngày qua. Bấm để sao lưu.
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}
