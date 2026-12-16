import { useEffect, useRef, useState } from "react";
import { words } from "../../lib/words";
import { gradeTyped, suggestedRating } from "../../lib/typing";
import RatingBar from "./RatingBar";

const VERDICT = {
  exact: "Chính xác!",
  form: "Đúng từ, nhưng câu này cần dạng khác.",
  close: "Gần đúng, sai chính tả.",
  wrong: "Chưa đúng.",
  blank: "Chưa nhớ ra.",
};

// Gõ đáp án rồi app tự chấm; kết quả chỉ là gợi ý (từ đồng nghĩa vẫn có thể đúng) nên vẫn chọn lại được.
// Phải đặt key theo thẻ để mỗi thẻ bắt đầu với ô trống.
export default function TypeAnswer({ word, shown, revealed, onReveal, ...rating }) {
  const [value, setValue] = useState("");
  const [grade, setGrade] = useState(null);
  const inputRef = useRef(null);

  // Máy có chuột/bàn phím: đặt sẵn con trỏ. Điện thoại thì không, để bàn phím ảo không che thẻ.
  useEffect(() => {
    if (!revealed && window.matchMedia?.("(pointer: fine)").matches) inputRef.current?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = (g) => {
    setGrade(g);
    onReveal();
  };
  const submit = (e) => {
    e.preventDefault();
    if (value.trim()) finish(gradeTyped(value, { word: word.word, shown, words }));
  };

  if (grade) {
    const suggest = suggestedRating(grade);
    return (
      <>
        <div className={`typed-fb ${suggest === "good" ? "ok" : "no"}`} role="status">
          <b>{VERDICT[grade]}</b>
          {grade !== "blank" && grade !== "exact" && (
            <span>
              {" "}
              Bạn gõ “{value.trim()}” · đáp án: <strong>{shown || word.word}</strong>
            </span>
          )}
        </div>
        <RatingBar {...rating} suggest={suggest} />
      </>
    );
  }
  // lật thẻ mà không gõ: tự chấm như bình thường
  if (revealed) return <RatingBar {...rating} />;

  return (
    <form className="actions type-form" onSubmit={submit}>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label="Gõ từ tiếng Anh"
        placeholder="Gõ từ tiếng Anh…"
        lang="en"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="done"
      />
      <div className="type-btns">
        <button type="button" className="type-btn" onClick={() => finish("blank")}>
          Không nhớ
        </button>
        <button type="submit" className="type-btn check" disabled={!value.trim()}>
          Kiểm tra
        </button>
      </div>
    </form>
  );
}
