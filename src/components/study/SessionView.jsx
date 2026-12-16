import { ArrowLeftRight, Check, Undo2, X } from "lucide-react";
import { isHard } from "../../lib/srs";
import { makeBlank } from "../../lib/quiz";
import { pickExample } from "../../lib/wordInfo";
import FlashCard from "./FlashCard";
import RatingBar from "./RatingBar";
import TypeAnswer from "./TypeAnswer";

const MODE_LABEL = {
  "en-vi": "Anh → Việt",
  listen: "Nghe → nghĩa",
  "vi-en": "Việt → Anh",
  cloze: "Điền câu",
};

// Câu ví dụ của lượt này và chỗ trống khoét trong câu đó
function clozeOf(w, card) {
  const example = pickExample(w, card) || w.example;
  const blank = makeBlank({ ...w, example });
  // câu xoay vòng không khoét được → dùng câu gốc
  return blank ? { example, blank } : { example: w.example, blank: makeBlank(w) };
}

function badgeOf(card, practice, intro) {
  if (intro) return ["new", "Từ mới · đọc & nghe"];
  if (isHard(card)) return ["hard", "Từ khó"];
  if (practice) return ["practice", "Luyện tập"];
  return card ? ["review", "Ôn tập"] : ["new", "Từ mới"];
}

export default function SessionView({ study, data, speech }) {
  const {
    session,
    index,
    current,
    showAnswer,
    enVi,
    cloze,
    listen,
    direction,
    typing,
    isIntro,
    practice,
    relearning,
    undo,
    sessionPct,
    swipe,
  } = study;
  const { cards, wordById } = data;
  const canType = !isIntro && (direction === "vi-en" || cloze);
  const typeOn = canType && typing;
  const rating = {
    card: cards[current.id],
    practice,
    relearning,
    intro: isIntro,
    onRate: study.commit,
  };

  return (
    <>
      <div className="session-bar">
        <div className="track">
          <i style={{ width: `${sessionPct}%` }} />
        </div>
        <span className="count">
          {index + 1} / {session.length}
        </span>
        <button className="chip btn" onClick={study.toggleDirection}>
          <ArrowLeftRight size={14} />
          {MODE_LABEL[direction]}
        </button>
        <button
          className="icon-btn sm"
          title="Hoàn tác thẻ vừa rồi (Z)"
          onClick={study.undoLast}
          disabled={!undo}
        >
          <Undo2 size={16} />
        </button>
        <button
          className="icon-btn sm"
          title="Kết thúc phiên"
          aria-label="Kết thúc phiên"
          onClick={study.finishEarly}
        >
          <X size={16} />
        </button>
      </div>

      <div className="stage" ref={swipe.stageRef}>
        {/* thẻ phía sau đứng trước trong DOM để khi lên làm thẻ chính, React giữ nguyên node (không nháy) */}
        {[index + 1, index]
          .filter((i) => session[i] != null)
          .map((i) => {
            const w = wordById.get(session[i]);
            if (!w) return null;
            const top = i === index;
            const intro = top && isIntro;
            const [badge, label] = badgeOf(cards[w.id], practice, intro);
            let example = intro ? w.example : pickExample(w, cards[w.id]) || w.example;
            let blank = null;
            if (cloze && !intro) ({ example, blank } = clozeOf(w, cards[w.id]));
            return (
              <div
                key={`${session[i]}-${i}`}
                className={`swipe ${top ? "top" : "behind"}`}
                ref={top ? swipe.swipeRef : null}
                {...(top ? swipe.handlers : {})}
              >
                <FlashCard
                  word={w}
                  flipped={top && showAnswer}
                  enVi={enVi || intro}
                  listen={listen && !intro}
                  intro={intro}
                  example={example}
                  hard={badge === "hard"}
                  blank={blank}
                  badge={badge}
                  label={label}
                  speak={speech.speak}
                />
              </div>
            );
          })}

        {/* bóng nằm sau thẻ, chữ nằm trên thẻ nên không bị che */}
        <div className="glow no" aria-hidden />
        <div className="glow yes" aria-hidden />
        <div className="mark no" aria-hidden>
          <X size={34} strokeWidth={3} />
          <span>CHƯA NHỚ</span>
        </div>
        <div className="mark yes" aria-hidden>
          <Check size={34} strokeWidth={3} />
          <span>ĐÃ NHỚ</span>
        </div>
      </div>

      {typeOn ? (
        <TypeAnswer
          key={`${direction}-${current.id}-${index}`}
          word={current}
          shown={cloze ? clozeOf(current, cards[current.id]).blank?.shown : undefined}
          revealed={showAnswer}
          onReveal={study.reveal}
          {...rating}
        />
      ) : (
        <RatingBar {...rating} />
      )}
      {/* để ngoài gesture-hint: dòng đó bị ẩn trên điện thoại */}
      {canType && (
        <button className="type-toggle" onClick={study.toggleTyping}>
          {typing ? "Tắt gõ từ" : "Bật gõ từ"}
        </button>
      )}
      <p className="gesture-hint">
        {isIntro ? (
          <>Đọc to từ này một lần, rồi bấm <b className="g">Tiếp tục</b> (hoặc vuốt thẻ)</>
        ) : (
          <>Vuốt thẻ sang <b className="g">phải = đã nhớ</b> · sang{" "}
        <b className="r">trái = chưa nhớ</b>
        <span className="kb-hint"> · Space để lật</span></>
        )}
      </p>
    </>
  );
}
