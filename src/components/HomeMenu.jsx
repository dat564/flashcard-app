import {
  ChevronRight,
  Compass,
  Flame,
  FolderOpen,
  GraduationCap,
  Layers,
  Library,
  Monitor,
  Moon,
  Sun,
  Type,
} from "lucide-react";

const TILES = [
  ["study", "Học từ vựng", Layers, "#6258e8"],
  ["pos", "Từ loại", Type, "#3b82f6"],
  ["exam", "Luyện thi", GraduationCap, "#f59e0b"],
  ["library", "Kho từ", Library, "#10b981"],
  ["expedition", "Thám hiểm", Compass, "#ef4444"],
  ["mine", "Từ của tôi", FolderOpen, "#a855f7"],
];
const NEXT = { auto: "light", light: "dark", dark: "auto" };

export default function HomeMenu({
  setTab,
  theme,
  setTheme,
  dueCount = 0,
  streak = 0,
}) {
  const ThemeIcon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  return (
    <section className="home">
      <header className="home-hero">
        <button
          className="home-theme"
          onClick={() => setTheme(NEXT[theme])}
          aria-label="Đổi giao diện"
        >
          <ThemeIcon size={18} />
        </button>
        <small>CHÀO MỪNG BẠN ĐẾN VỚI</small>
        <h1>TOEIC Recall</h1>
        <div className="home-chips">
          <span>
            <b>{dueCount}</b> thẻ đến hạn
          </span>
          <span>
            <Flame size={14} /> <b>{streak}</b> ngày liên tiếp
          </span>
        </div>
      </header>

      <div className="home-body">
        <button className="home-cta" onClick={() => setTab("study")}>
          <span>
            <b>{dueCount > 0 ? "Ôn bài hôm nay" : "Học từ mới"}</b>
            <small>
              {dueCount > 0
                ? `${dueCount} thẻ đang chờ bạn`
                : "Bắt đầu một phiên học ngắn"}
            </small>
          </span>
          <ChevronRight size={22} />
        </button>

        <h2>Các chức năng</h2>
        <div className="home-grid">
          {TILES.map(([key, label, Icon, color]) => (
            <button
              key={key}
              className="home-tile"
              style={{ "--c": color }}
              onClick={() => setTab(key)}
            >
              <span className="home-ico">
                <Icon size={30} strokeWidth={1.8} />
              </span>
              <span className="home-label">{label}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
