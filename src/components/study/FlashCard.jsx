import { Headphones } from "lucide-react";
import { metaOf } from "../../lib/utils";
import { TOPIC_LABEL } from "../../lib/levels";
import SoundButton from "../SoundButton";
import WordExtras from "./WordExtras";

// Một thẻ lật (mặt trước + mặt sau)
export default function FlashCard({
  word: w,
  flipped,
  enVi,
  listen, // chế độ nghe: mặt trước chỉ có tiếng, không lộ chữ
  intro, // thẻ giới thiệu từ mới: mặt sau hiện từ tiếng Anh to + phiên âm + nghĩa + ví dụ
  blank, // chế độ điền câu: kết quả makeBlank(w) ({before, after}) hoặc null
  badge,
  label,
  speak,
  example, // câu ví dụ đang dùng (xoay vòng); mặc định w.example
  hard, // từ khó: hiện thêm khung trợ giúp ở mặt sau
}) {
  const ex = example || w.example;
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
          ) : listen ? (
            <>
              <Headphones className="listen-icon" size={56} aria-hidden />
              <div className="meta small">Nghe và nhớ nghĩa của từ</div>
              <SoundButton label="Nghe lại" onPlay={() => speak(w.word)} />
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
              {ex && <div className="example">{ex}</div>}
              {TOPIC_LABEL[w.t] && <div className="meta small">{TOPIC_LABEL[w.t]}</div>}
              {sound}
            </>
          ) : listen ? (
            <>
              <div className="word intro-word">{w.word}</div>
              <div className="meta">{metaOf(w)}</div>
              <div className="meaning intro-meaning">{w.meaning}</div>
              {ex && <div className="example">{ex}</div>}
              <WordExtras w={w} example={ex} hard={hard} />
              {sound}
            </>
          ) : enVi ? (
            <>
              <div className="meaning">{w.meaning}</div>
              {ex && <div className="example">{ex}</div>}
              <div className="meta small">
                {w.word}
                {w.pos ? `  ·  ${w.pos}` : ""}
                {TOPIC_LABEL[w.t] ? `  ·  ${TOPIC_LABEL[w.t]}` : ""}
              </div>
              <WordExtras w={w} example={ex} hard={hard} />
            </>
          ) : (
            <>
              <div className="word">{w.word}</div>
              <div className="meta">{metaOf(w)}</div>
              {ex && <div className="example">{ex}</div>}
              {TOPIC_LABEL[w.t] && <div className="meta small">{TOPIC_LABEL[w.t]}</div>}
              <WordExtras w={w} example={ex} hard={hard} />
              {sound}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
