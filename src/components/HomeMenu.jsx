import {
  ArrowRight,
  Brain,
  CheckCircle2,
  ChevronRight,
  Compass,
  FolderOpen,
  Monitor,
  Moon,
  Sun,
  Type,
} from "lucide-react";
import WeekStrip from "./WeekStrip";

const TILES = [
  ["study", "Học từ vựng", "Flashcard, ôn theo lịch FSRS", Brain],
  ["pos", "Luyện từ loại", "Danh từ, động từ, tính từ…", Type],
  ["expedition", "Thám hiểm", "Chinh phục bản đồ từ vựng", Compass],
  ["mine", "Từ của tôi", "Danh sách từ riêng", FolderOpen],
];
const NEXT = { auto: "light", light: "dark", dark: "auto" };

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
          <span className="logo">
            <Brain size={19} />
          </span>
          <b>TOEIC Recall</b>
        </span>
        <button
          className="icon-btn"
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
              <div>
                <strong>{newCount}</strong>
                <span>từ mới</span>
              </div>
            </div>
          )}
          <span className="home-go" aria-hidden="true">
            {done ? "Mở" : "Học"} <ArrowRight size={18} />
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

      {week && <WeekStrip week={week} streak={streak} />}

      <h2>Luyện tập</h2>
      <div className="plist">
        {TILES.map(([key, label, desc, Icon]) => (
          <button key={key} onClick={() => setTab(key)}>
            <Icon size={22} strokeWidth={1.9} />
            <span>
              <b>{label}</b>
              <small>{desc}</small>
            </span>
            <ChevronRight size={18} />
          </button>
        ))}
      </div>
    </section>
  );
}
