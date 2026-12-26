import { enrichOf } from "../../lib/wordInfo";

// Mặt sau thẻ: đúng một cụm hay đi với từ (cụm đầu tiên trong dữ liệu enrich). Không có thì không vẽ gì.
export default function WordExtras({ w }) {
  const c = enrichOf(w).col[0];
  if (!c) return null;
  return (
    <div className="extras">
      <span className="extras-label">Hay đi với</span>
      <b>{c.en}</b>
      {c.vi && <span>{c.vi}</span>}
    </div>
  );
}
