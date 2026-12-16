import { useEffect, useRef } from "react";
import { Check, Sparkles, X } from "lucide-react";
import { RATINGS } from "../../lib/constants";
import { fmtInterval, nextSchedule } from "../../lib/srs";

const ICONS = { again: X, good: Check };

// suggest: mức app chấm sau khi người học gõ từ; nút đó được làm nổi và nhận Enter
export default function RatingBar({ card, practice, relearning, intro, onRate, suggest }) {
  const suggestRef = useRef(null);
  useEffect(() => {
    if (suggest) suggestRef.current?.focus({ preventScroll: true });
  }, [suggest]);
  // Lần đầu gặp từ mới: chỉ đọc + nghe rồi tiếp tục (lát nữa sẽ tự kiểm tra, lúc đó mới chấm)
  if (intro)
    return (
      <div className="actions">
        <div className="rating single">
          <button className="rate good" onClick={() => onRate("good")}>
            <b>
              <Check size={18} /> Đã xem · Tiếp tục
            </b>
            <small>Lát nữa bạn sẽ tự kiểm tra từ này →</small>
          </button>
        </div>
        <button className="known-btn" title="Phím tắt: 3" onClick={() => onRate("known")}>
          <Sparkles size={14} /> Đã biết từ này · ôn lại sau{" "}
          {fmtInterval(nextSchedule(card, "known").interval)}
        </button>
      </div>
    );
  return (
    <div className="actions">
      <div className="rating">
        {RATINGS.map((r) => {
          const Icon = ICONS[r.key];
          return (
            <button
              key={r.key}
              ref={r.key === suggest ? suggestRef : null}
              className={`rate ${r.key}${r.key === suggest ? " suggest" : ""}`}
              onKeyDown={(e) => e.repeat && e.key === "Enter" && e.preventDefault()} // giữ Enter không tự chấm luôn
              onClick={() => onRate(r.key)}
            >
              <b>
                <Icon size={18} /> {r.label}
              </b>
              <small>
                {r.key === "again" ? "← " : ""}
                {practice
                  ? "Không đổi lịch ôn"
                  : relearning
                  ? "Xong, ôn ngày mai"
                  : r.key === "again"
                  ? "Hỏi lại 1 lần nữa"
                  : `${fmtInterval(nextSchedule(card, r.key).interval)} nữa`}
                {r.key === "good" ? " →" : ""}
              </small>
            </button>
          );
        })}
      </div>
      {/* Từ mới: "Đã biết từ này"; thẻ đang ôn: "Quá dễ" (đẩy xa hơn bình thường) */}
      {!practice && !relearning && (
        <button
          className="known-btn"
          title="Phím tắt: 3"
          onClick={() => onRate("known")}
        >
          <Sparkles size={14} /> {card ? "Quá dễ" : "Đã biết từ này"} · ôn lại sau{" "}
          {fmtInterval(nextSchedule(card, "known").interval)}
        </button>
      )}
    </div>
  );
}
