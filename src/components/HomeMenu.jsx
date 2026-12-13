import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Compass,
  Flame,
  FolderOpen,
  Monitor,
  Moon,
  Sun,
  Type,
} from "lucide-react";

const TILES = [
  ["study", "Học từ vựng", "Flashcard, ôn theo lịch FSRS", Brain, "#6258e8"],
  ["pos", "Luyện từ loại", "Danh từ, động từ, tính từ…", Type, "#3b82f6"],
  ["expedition", "Thám hiểm", "Chinh phục bản đồ từ vựng", Compass, "#ef4444"],
  ["mine", "Từ của tôi", "Danh sách từ riêng", FolderOpen, "#a855f7"],
];
const NEXT = { auto: "light", light: "dark", dark: "auto" };
const DAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

export default function HomeMenu({
  setTab,
  theme,
  setTheme,
  dueCount = 0,
  newCount = 0,
  streak = 0,
  week,
  learned = 0,
  total = 0,
}) {
  const ThemeIcon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  const done = dueCount + newCount === 0;
  const pct = total ? Math.round((learned / total) * 100) : 0;
  const date = new Date().toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <section className="home">
      <header className="home-top">
        <span className="home-brand">
          <span className="home-logo">
            <Brain size={19} />
          </span>
          <b>TOEIC Recall</b>
        </span>
        <button
          className="home-theme"
          onClick={() => setTheme(NEXT[theme])}
          aria-label="Đổi giao diện"
        >
          <ThemeIcon size={18} />
        </button>
      </header>

      <div className="home-greet">
        <small>{date}</small>
        <h1>{done ? "Hôm nay bạn đã xong!" : "Sẵn sàng ôn từ chưa?"}</h1>
      </div>

      <button className="home-today" onClick={() => setTab("study")}>
        <div className="home-today-main">
          {done ? (
            <span className="home-done">
              <CheckCircle2 size={34} />
              <span>
                Không còn thẻ nào đến hạn.
                <br />
                Học thêm từ mới nếu bạn còn hứng.
              </span>
            </span>
          ) : (
            <div className="home-nums">
              <div>
                <strong>{dueCount}</strong>
                <span>thẻ cần ôn</span>
              </div>
              <i aria-hidden="true" />
              <div>
                <strong>{newCount}</strong>
                <span>từ mới</span>
              </div>
            </div>
          )}
          <span className="home-go" aria-hidden="true">
            <ArrowRight size={22} />
          </span>
        </div>
        <div className="home-prog">
          <div className="home-bar">
            <i style={{ width: `${pct}%` }} />
          </div>
          <small>
            Đã làm quen {learned}/{total} từ · {pct}%
          </small>
        </div>
      </button>

      {week && (
        <div className="home-week" role="group" aria-label="Tuần này">
          <div className="home-streak">
            <Flame size={20} />
            <span>
              <b>{streak}</b> ngày liên tiếp
            </span>
            <small>
              Tuần này {week.done}/{week.goal} ngày
            </small>
          </div>
          <div className="home-days">
            {week.days.map((d, i) => (
              <span
                key={d.key}
                className={`${d.active ? "on" : ""}${d.today ? " today" : ""}${
                  d.future ? " future" : ""
                }`}
              >
                <i>{d.active ? "✓" : ""}</i>
                <small>{DAYS[i]}</small>
              </span>
            ))}
          </div>
        </div>
      )}

      <h2>Luyện tập</h2>
      <div className="home-grid">
        {TILES.map(([key, label, desc, Icon, color]) => (
          <button
            key={key}
            className="home-tile"
            style={{ "--c": color }}
            onClick={() => setTab(key)}
          >
            <span className="home-ico">
              <Icon size={24} strokeWidth={1.9} />
            </span>
            <b>{label}</b>
            <small>{desc}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
