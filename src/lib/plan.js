import { DAY } from "./constants";
import { priorityOf } from "./levels";

// Nhịp học theo ngày thi: cần học bao nhiêu từ mới mỗi ngày để kịp học hết nhóm từ mục tiêu,
// chừa REVIEW_BUFFER ngày cuối chỉ để ôn (từ học sát ngày thi gần như không được ôn lại).
export const REVIEW_BUFFER = 7;
export const GOALS = {
  1: "Từ TOEIC ưu tiên (cốt lõi)",
  2: "Ưu tiên + từ hữu ích chung",
};

// "YYYY-MM-DD" → số ngày từ hôm nay đến ngày thi (làm tròn theo ngày dương lịch; null nếu sai định dạng)
export function daysUntil(dateStr, now = Date.now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || "");
  if (!m) return null;
  const exam = new Date(+m[1], +m[2] - 1, +m[3]).getTime();
  const t = new Date(now);
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
  return Math.round((exam - today) / DAY);
}

// unseen: các từ CHƯA học của kho; goalTier: 1 hoặc 2 (học các từ có ưu tiên ≤ goalTier)
export function paceForExam({ examDate, unseen, goalTier = 1, now = Date.now() }) {
  const daysLeft = daysUntil(examDate, now);
  if (daysLeft == null) return null;
  const remaining = unseen.filter((w) => priorityOf(w) <= goalTier).length;
  const studyDays = daysLeft - REVIEW_BUFFER;
  if (daysLeft < 0) return { daysLeft, remaining, perDay: 0, status: "past" };
  if (remaining === 0) return { daysLeft, remaining, perDay: 0, status: "done" };
  if (studyDays <= 0) {
    // quá sát ngày thi: học dồn những gì còn kịp, ưu tiên nhất trước
    return { daysLeft, remaining, perDay: Math.min(remaining, 40), status: "late" };
  }
  const perDay = Math.ceil(remaining / studyDays);
  return { daysLeft, remaining, perDay, status: perDay > 40 ? "heavy" : "ok" };
}
