import { useEffect, useState } from "react";
import {
  BarChart3,
  Brain,
  Compass,
  FolderOpen,
  GraduationCap,
  Home,
  LayoutGrid,
  Library,
  Menu,
  Monitor,
  Moon,
  Settings,
  Sun,
  Type,
} from "lucide-react";
import { scrollToTop } from "../lib/scrollTop";
import { useIsMobile } from "../hooks/useIsMobile";

// Desktop
const MAIN = [
  ["study", "Trang chủ", Home],
  ["exam", "Luyện thi", GraduationCap],
  ["library", "Kho từ", Library],
];
const MORE = [
  ["pos", "Luyện từ loại", Type, "Danh từ, động từ, tính từ, trạng từ"],
  ["expedition", "Thám hiểm", Compass, "Chinh phục bản đồ từ vựng"],
  ["mine", "Từ của tôi", FolderOpen, "Danh sách từ riêng"],
  ["stats", "Thống kê & cài đặt", BarChart3, "Tiến độ, nhắc học, sao lưu"],
];
// Mobile: luôn 4 tab
const MOBILE = [
  ["home", "Trang chủ", LayoutGrid],
  ["exam", "Luyện thi", GraduationCap],
  ["library", "Kho từ", Library],
  ["stats", "Cài đặt", Settings],
];
const NEXT_THEME = { auto: "light", light: "dark", dark: "auto" };
const THEME_NAME = { auto: "tự động", light: "sáng", dark: "tối" };

const ThemeIcon = ({ theme }) =>
  theme === "dark" ? (
    <Moon size={20} />
  ) : theme === "light" ? (
    <Sun size={20} />
  ) : (
    <Monitor size={20} />
  );

export default function Nav({ tab, setTab, theme, setTheme, hidden = false }) {
  const mobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const moreOn = MORE.some(([k]) => k === tab);
  const go = (k) => {
    setTab(k);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open]);

  if (mobile) {
    if (hidden) return null; // đang ở trang chức năng: ẩn thanh điều hướng
    return (
      <header className="nav">
        <nav className="tabs" aria-label="Điều hướng">
          {MOBILE.map(([key, label, Icon]) => (
            <button
              key={key}
              className={tab === key ? "on" : ""}
              onClick={() => go(key)}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </header>
    );
  }

  return (
    <>
      <header className="nav">
        <div className="brand">
          <span className="logo">
            <Brain size={20} />
          </span>
          <b>TOEIC Recall</b>
        </div>
        <nav className="tabs" aria-label="Điều hướng">
          {MAIN.map(([key, label, Icon]) => (
            <button
              key={key}
              className={tab === key ? "on" : ""}
              onClick={() => go(key)}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
          <button
            className={`more-tab${moreOn || open ? " on" : ""}`}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <Menu size={17} />
            <span>Thêm</span>
          </button>
        </nav>
        <div className="nav-right">
          <button
            className="icon-btn"
            title={`Giao diện: ${THEME_NAME[theme]} (bấm để đổi)`}
            onClick={() => setTheme(NEXT_THEME[theme])}
          >
            <ThemeIcon theme={theme} />
          </button>
        </div>
      </header>

      {open && (
        <div className="more-sheet-wrap" onClick={() => setOpen(false)}>
          <div
            className="more-sheet"
            role="menu"
            onClick={(e) => e.stopPropagation()}
          >
            {MORE.map(([key, label, Icon, desc]) => (
              <button
                key={key}
                role="menuitem"
                className={tab === key ? "on" : ""}
                onClick={() => go(key)}
              >
                <Icon size={20} />
                <span>
                  <b>{label}</b>
                  <small>{desc}</small>
                </span>
              </button>
            ))}
            <button role="menuitem" onClick={() => setTheme(NEXT_THEME[theme])}>
              <ThemeIcon theme={theme} />
              <span>
                <b>Giao diện: {THEME_NAME[theme]}</b>
                <small>Bấm để đổi sáng / tối / tự động</small>
              </span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
