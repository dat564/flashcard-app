import { metaOf } from "../../lib/utils";
import { TOPIC_LABEL } from "../../lib/levels";
import SoundButton from "../SoundButton";

// Một thẻ lật (mặt trước + mặt sau)
export default function FlashCard({
  word: w,
  flipped,
  enVi,
  intro, // thẻ giới thiệu từ mới: mặt sau hiện từ tiếng Anh to + phiên âm + nghĩa + ví dụ
  blank, // chế độ điền câu: kết quả makeBlank(w) ({before, after}) hoặc null
  badge,
  label,
  speak,
}) {
  const sound = <SoundButton onPlay={() => speak(w.word)} />;
  return (
    <div className={`flip ${flipped ? "flipped" : ""}`}>
      <div className="flip-inner">
        <div className="face front">
          <span className={`badge ${badge}`}>{label}</span>
          {enVi ? (
            <>
              <div className="word">{w.word}</div>
              <div className="meta">{metaOf(w)}</div>
              {sound}
            </>
          ) : blank ? (
            <>
              <div className="cloze">
                {blank.before}
                <span className="cloze-gap">＿＿＿＿</span>
                {blank.after}
              </div>
              <div className="meta small">Gợi ý: {w.meaning}</div>
            </>
          ) : (
            <div className="word vi">{w.meaning}</div>
          )}
          <div className="flip-hint">Chạm để lật thẻ</div>
        </div>
        <div className="face back">
          <span className={`badge ${badge}`}>{label}</span>
          {intro ? (
            <>
              <div className="word intro-word">{w.word}</div>
              <div className="meta">{metaOf(w)}</div>
              <div className="meaning intro-meaning">{w.meaning}</div>
              {w.example && <div className="example">{w.example}</div>}
              {TOPIC_LABEL[w.t] && <div className="meta small">{TOPIC_LABEL[w.t]}</div>}
              {sound}
            </>
          ) : enVi ? (
            <>
              <div className="meaning">{w.meaning}</div>
              {w.example && <div className="example">{w.example}</div>}
              <div className="meta small">
                {w.word}
                {w.pos ? `  ·  ${w.pos}` : ""}
                {TOPIC_LABEL[w.t] ? `  ·  ${TOPIC_LABEL[w.t]}` : ""}
              </div>
            </>
          ) : (
            <>
              <div className="word">{w.word}</div>
              <div className="meta">{metaOf(w)}</div>
              {w.example && <div className="example">{w.example}</div>}
              {TOPIC_LABEL[w.t] && <div className="meta small">{TOPIC_LABEL[w.t]}</div>}
              {sound}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
