import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { GOALS, paceForExam, REVIEW_BUFFER } from "../../lib/plan";
import { PRIORITY_LABEL, priorityOf } from "../../lib/levels";

// Mô tả một dòng cho kết quả của paceForExam (dùng ở màn hình bắt đầu và ở Thống kê)
export function paceText(pace, goalTier = 1) {
  if (!pace) return "";
  const goal = goalTier === 1 ? "từ TOEIC ưu tiên" : "từ ưu tiên và hữu ích";
  switch (pace.status) {
    case "past":
      return "Ngày thi đã qua. Hãy đặt ngày thi mới.";
    case "done":
      return `Bạn đã đưa hết ${goal} vào học. Từ giờ tập trung ôn lại và làm đề.`;
    case "late":
      return `Chỉ còn ${pace.daysLeft} ngày: học dồn ${pace.perDay} từ ưu tiên nhất mỗi ngày và ôn lại thật đều.`;
    case "heavy":
      return `Còn ${pace.daysLeft} ngày, ${pace.remaining} ${goal} chưa học: cần ${pace.perDay} từ/ngày là khá nặng. Hãy cân nhắc chỉ học nhóm "ưu tiên".`;
    default:
      return `Còn ${pace.daysLeft} ngày, ${pace.remaining} ${goal} chưa học: học ${pace.perDay} từ mới/ngày là kịp (chừa ${REVIEW_BUFFER} ngày cuối để ôn).`;
  }
}

// Cài đặt: ngày thi, nhóm từ mục tiêu, học từ mới 2 bước
export default function ExamGoal({ progress, setProgress, data, newLimit, setNewLimit }) {
  const settings = progress.settings || {};
  const goalTier = settings.goalTier === 2 ? 2 : 1;
  const [date, setDate] = useState(settings.examDate || "");
  const set = (patch) => setProgress((p) => ({ ...p, settings: { ...p.settings, ...patch } }));
  const unseen = data.isMain ? data.newWords : [];
  const pace = paceForExam({ examDate: settings.examDate, unseen, goalTier });
  const applyPerDay = () => {
    const n = Math.min(100, Math.max(5, pace.perDay));
    setNewLimit(n);
    set({ newPerDay: n });
  };
  const counts = [1, 2, 3].map((p) => [p, unseen.filter((w) => priorityOf(w) === p).length]);

  return (
    <div className="panel wide">
      <h3>
        <CalendarClock size={16} /> Kế hoạch thi TOEIC
      </h3>
      <label className="muted" htmlFor="exam-date">
        Ngày thi dự kiến
      </label>
      <input
        id="exam-date"
        type="date"
        value={date}
        onChange={(e) => {
          setDate(e.target.value);
          set({ examDate: e.target.value || null });
        }}
      />
      <h3>Nhóm từ muốn học xong trước ngày thi</h3>
      <select value={goalTier} onChange={(e) => set({ goalTier: +e.target.value })}>
        {Object.entries(GOALS).map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>
      {pace ? (
        <>
          <p className="plan-line">{paceText(pace, goalTier)}</p>
          {pace.perDay > 0 && pace.perDay !== newLimit && (
            <button className="more-btn strong" onClick={applyPerDay}>
              Đặt {Math.min(100, Math.max(5, pace.perDay))} từ mới mỗi ngày
            </button>
          )}
        </>
      ) : (
        <p className="muted">Chọn ngày thi để app tính số từ mới nên học mỗi ngày.</p>
      )}
      {data.isMain && (
        <p className="muted">
          Chưa học:{" "}
          {counts.map(([p, n]) => `${n} ${PRIORITY_LABEL[p].toLowerCase().replace("toeic", "TOEIC")}`).join(" · ")}. Thứ tự học từ
          mới mặc định là "Ưu tiên TOEIC".
        </p>
      )}
      <h3>Cách học từ mới</h3>
      <label className="check-row">
        <input
          type="checkbox"
          checked={settings.introNew !== false}
          onChange={(e) => set({ introNew: e.target.checked })}
        />{" "}
        2 bước: xem & nghe từ mới → vài thẻ sau tự kiểm tra (khuyên dùng)
      </label>
      <p className="muted">
        Bước 1 chỉ để đọc, nghe và nói theo, không chấm. Bước 2 bạn phải tự nhớ lại trước khi lật thẻ; chỉ lúc
        đó mới tính vào lịch ôn. Cách này giúp từ mới "vào đầu" chắc hơn so với chấm ngay lần đầu thấy từ.
      </p>
    </div>
  );
}
