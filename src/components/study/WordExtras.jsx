import { useMemo } from "react";
import { words } from "../../lib/words";
import { enrichOf, examplesOf, familyOf } from "../../lib/wordInfo";

// Phần mở rộng ở mặt sau thẻ: họ từ + cụm đi kèm; từ khó thì thêm các câu ví dụ khác và gợi ý cách nhớ.
// Không có dữ liệu nào thì không vẽ gì (thẻ giữ nguyên như cũ).
export default function WordExtras({ w, example, hard }) {
  const fam = useMemo(() => familyOf(w, words), [w]);
  const { col } = enrichOf(w);
  const others = hard ? examplesOf(w).filter((x) => x !== example) : [];
  if (!fam.length && !col.length && !others.length && !hard) return null;
  return (
    <div className={`extras${hard ? " hard" : ""}`} onClick={(e) => e.stopPropagation()}>
      {fam.length > 0 && (
        <div className="extras-row">
          <b>Họ từ</b>
          {fam.map((x) => (
            <span key={x.id} className="extras-chip" title={x.meaning}>
              {x.word}
              {x.pos ? <i> {x.pos}</i> : null}
            </span>
          ))}
        </div>
      )}
      {col.length > 0 && (
        <div className="extras-row">
          <b>Hay đi với</b>
          {col.map((c) => (
            <span key={c.en} className="extras-chip">
              {c.en}
              {c.vi ? <i> · {c.vi}</i> : null}
            </span>
          ))}
        </div>
      )}
      {others.map((x) => (
        <div key={x} className="extras-ex">
          {x}
        </div>
      ))}
      {hard && (
        <div className="extras-tip">
          Từ này hay quên: đọc to một cụm hoặc một câu ở trên thay vì học riêng từ, hoặc tự đặt một câu của bạn.
        </div>
      )}
    </div>
  );
}
