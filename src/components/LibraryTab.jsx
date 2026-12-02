import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { words } from "../lib/words";
import { isHard, statusOf } from "../lib/srs";
import { levelOf, LEVEL_LABEL, LEVELS, TOPIC_LABEL } from "../lib/levels";
import WordRow from "./WordRow";

export default function LibraryTab({ cards, speak }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [level, setLevel] = useState("all");
  const [topic, setTopic] = useState("all"); // chủ đề TOEIC: "all" | mã chủ đề | "none" (chưa thuộc chủ đề nào)
  const [shown, setShown] = useState(100);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = Date.now();
    return words.filter((w) => {
      const match =
        !q ||
        [w.word, w.meaning, w.example, w.ipa].some((v) =>
          (v || "").toLowerCase().includes(q)
        );
      if (!match) return false;
      if (level !== "all" && levelOf(w) !== +level) return false;
      if (topic === "none" ? w.t : topic !== "all" && w.t !== topic) return false;
      const c = cards[w.id];
      if (filter === "hard") return isHard(c);
      return filter === "all" || statusOf(c, now) === filter;
    });
  }, [query, filter, level, topic, cards]);

  return (
    <section className="page">
      <h1>Kho từ vựng</h1>
      <div className="toolbar">
        <div className="search">
          <Search size={17} />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(100);
            }}
            placeholder="Tìm từ, nghĩa hoặc câu ví dụ..."
          />
        </div>
        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setShown(100);
          }}
        >
          <option value="all">Tất cả trạng thái</option>
          <option value="new">Chưa học</option>
          <option value="due">Đến hạn ôn</option>
          <option value="learning">Đã lên lịch</option>
          <option value="hard">Từ khó</option>
        </select>
        <select
          value={level}
          onChange={(e) => {
            setLevel(e.target.value);
            setShown(100);
          }}
        >
          <option value="all">Mọi mức độ</option>
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {LEVEL_LABEL[l]}
            </option>
          ))}
        </select>
        <select
          aria-label="Chủ đề TOEIC"
          value={topic}
          onChange={(e) => {
            setTopic(e.target.value);
            setShown(100);
          }}
        >
          <option value="all">Mọi chủ đề TOEIC</option>
          {Object.entries(TOPIC_LABEL).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
          <option value="none">Chưa phân chủ đề</option>
        </select>
      </div>
      <div className="table">
        <div className="table-sum">
          Hiển thị <b>{filtered.length}</b> / {words.length} từ
        </div>
        {filtered.slice(0, shown).map((w) => (
          <WordRow key={w.id} word={w} card={cards[w.id]} speak={speak} showHard />
        ))}
        {filtered.length > shown && (
          <button className="more" onClick={() => setShown((s) => s + 200)}>
            Xem thêm {Math.min(200, filtered.length - shown)} từ
          </button>
        )}
        {filtered.length === 0 && (
          <div className="no-results">
            Không tìm thấy từ phù hợp. Thử từ khóa khác hoặc đổi bộ lọc.
          </div>
        )}
      </div>
    </section>
  );
}
