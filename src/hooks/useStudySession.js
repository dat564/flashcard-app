import { useEffect, useRef, useState } from "react";
import { PRACTICE_MAX, INTRO_GAP, TYPING_KEY, TOPIC_NEW_MAX, TOPIC_REVIEW_MAX } from "../lib/constants";
import { nextSchedule, insertRelearn, dueAt } from "../lib/srs";
import { shouldBreak } from "../lib/chunks";
import { logReview, removeReview } from "../lib/storage";
import { shuffle } from "../lib/utils";
import { summarizeSession } from "../lib/sessionSummary";
import { preloadAudio, unlockAudio } from "../lib/audio";
import { useSwipe } from "./useSwipe";

// Các kiểu thẻ, theo thứ tự xoay vòng của nút đổi chế độ:
// Anh → Việt · Nghe → nghĩa (chỉ phát tiếng) · Việt → Anh · Điền từ vào câu
const DIRECTIONS = ["en-vi", "listen", "vi-en", "cloze"];

// Toàn bộ phiên học thẻ: hàng đợi, chấm điểm, hoàn tác, vuốt, tự đọc, phím tắt.
export function useStudySession({
  data,
  progress,
  setProgress,
  today,
  speech,
  deckId,
  newLimit,
  tab,
  setTab,
  setToast,
}) {
  const { cards, deck, wordById, newWords, dueQueue, hardIds } = data;
  const { speak, autoSpeak, voiceMode } = speech;

  const [direction, setDirection] = useState("en-vi"); // một trong DIRECTIONS
  const [typing, setTyping] = useState(() => localStorage.getItem(TYPING_KEY) !== "0");
  const [showAnswer, setShowAnswer] = useState(false);
  const [session, setSession] = useState([]);
  const [index, setIndex] = useState(0);
  const [practice, setPractice] = useState(false); // luyện tập: không đổi lịch ôn
  const [lastSession, setLastSession] = useState(null); // {deckId, ids}
  const [undo, setUndo] = useState(null); // trạng thái trước khi chấm thẻ gần nhất
  const [relearn, setRelearn] = useState([]); // id thẻ vừa bấm "Chưa nhớ", đang được hỏi lại trong phiên
  const [tally, setTally] = useState([]); // các lượt chấm trong phiên: {id, r, isNew, pass, t}
  const [meta, setMeta] = useState({ startedAt: 0, mode: "due" });
  const [summary, setSummary] = useState(null); // tổng kết phiên vừa xong (hiện cho tới khi bấm Xong)
  const [introduced, setIntroduced] = useState([]); // từ mới đã XEM (giới thiệu) trong phiên, chờ tự kiểm tra
  const [pause, setPause] = useState(null); // nghỉ giữa phiên: {done, left, good, again} hoặc null
  const spokenRef = useRef(""); // thẻ đã tự đọc, để không đọc lặp

  const enVi = direction === "en-vi";
  const cloze = direction === "cloze";
  const listen = direction === "listen"; // luôn phát tiếng, kể cả khi tắt "tự đọc" (không nghe thì không có đề bài)
  const introOn = progress.settings?.introNew !== false; // học từ mới 2 bước: xem → tự kiểm tra
  const startsIntro = (id, seen, prac = practice) =>
    introOn && !prac && id != null && !cards[id] && !seen.includes(id);
  const current = session[index] ? wordById.get(session[index]) : null;
  // Lần đầu gặp từ mới: chỉ để ĐỌC + NGHE (không chấm, không đổi lịch); vài thẻ sau mới tự kiểm tra
  const isIntro = !!current && startsIntro(current.id, introduced);
  const showEn = enVi || isIntro; // thẻ giới thiệu luôn hiện từ tiếng Anh + nghĩa + ví dụ
  const lastIds =
    lastSession && lastSession.deckId === deckId
      ? lastSession.ids.filter((id) => wordById.has(id))
      : [];
  const relearning = !practice && !!current && relearn.includes(current.id);
  const sessionPct = session.length
    ? Math.round((index / session.length) * 100)
    : 0;

  const swipe = useSwipe({
    index,
    session,
    onTap: () => setShowAnswer((v) => !v),
    onDecide: (r) => commit(r),
  });

  /* ---------- chấm điểm ---------- */
  function setRating(rating) {
    if (!current) return;
    if (isIntro && rating !== "known") return finishIntro();
    const old = cards[current.id];
    const again = rating === "again";
    const known = rating === "known"; // "Đã biết từ này" (từ mới) / "Quá dễ" (thẻ đang ôn)
    // Lượt hỏi lại (lần thứ hai trong phiên): KHÔNG đổi lịch ôn / thống kê
    // (lần "Chưa nhớ" đầu tiên đã tính rồi)
    const isRelearnPass = !practice && relearn.includes(current.id);
    const scheduled = nextSchedule(old, rating);
    // Ghi nhật ký lượt ôn thật (dùng để tối ưu tham số FSRS); luyện tập và lượt hỏi lại không tính
    // ("Đã biết" cũng không ghi: đó không phải một lần thử nhớ thật nên sẽ làm lệch việc tối ưu FSRS)
    const logT = !practice && !isRelearnPass && !known ? Date.now() : null;
    if (logT) logReview({ c: current.id, t: logT, g: again ? 1 : 3, n: old ? 0 : 1 });
    const entry = {
      id: current.id,
      r: again ? "again" : "good", // "Đã biết" tính là nhớ trong tổng kết
      known,
      isNew: !practice && !old, // luyện tập không tính là học từ mới
      pass: isRelearnPass ? 2 : 1,
      t: Date.now(),
    };
    const nextTally = [...tally, entry];
    setTally(nextTally);
    setUndo({
      tally,
      introduced,
      logT,
      session,
      index,
      id: current.id,
      old,
      day: progress.stats?.[today],
      today,
      practice,
      relearn,
    });
    if (!isRelearnPass) {
      setProgress((p) => {
        const st = { ...(p.stats || {}) };
        const day = {
          ...(st[today] || { reviewed: 0, correct: 0, newLearned: 0 }),
        };
        if (practice) {
          // luyện tập: chỉ ghi nhận hoạt động (tính chuỗi ngày), không đổi lịch ôn
          day.practiced = (day.practiced || 0) + 1;
          st[today] = day;
          return { ...p, stats: st };
        }
        day.reviewed += 1;
        if (!again) day.correct += 1;
        if (!old && typeof current.id === "number") {
          day.newLearned += 1; // chỉ kho chung tính vào hạn mức từ mới/ngày
          if (known) day.known = (day.known || 0) + 1; // từ "đã biết" không tốn hạn mức từ mới
        }
        st[today] = day;
        return {
          ...p,
          cards: {
            ...(p.cards || {}),
            [current.id]: { ...scheduled, lastReviewed: Date.now() },
          },
          stats: st,
        };
      });
    }
    // Thẻ "Chưa nhớ" (không phải luyện tập) được hỏi lại ĐÚNG 1 LẦN sau vài thẻ.
    // Lượt hỏi lại chỉ để ôn thêm: dù nhớ hay không, lịch vẫn là ngày mai (đã hẹn từ lần sai đầu).
    let nextSession = session;
    if (!practice && again && !isRelearnPass) {
      nextSession = insertRelearn(session, index, current.id);
      setRelearn((r) => [...r, current.id]);
    } else if (isRelearnPass) {
      setRelearn((r) => r.filter((id) => id !== current.id));
    }
    const next = index + 1;
    if (next >= nextSession.length) {
      setSession([]);
      setIndex(0);
      setShowAnswer(false);
      setRelearn([]);
      setSummary(
        summarizeSession({
          entries: nextTally,
          startedAt: meta.startedAt,
          endedAt: Date.now(),
          practice,
          mode: meta.mode,
        })
      );
    } else {
      setSession(nextSession);
      setIndex(next);
      setShowAnswer(startsIntro(nextSession[next], introduced));
      // nghỉ giữa phiên sau mỗi CHUNK_SIZE thẻ
      const done = nextTally.filter((e) => e.pass === 1).length;
      const left = nextSession.length - next;
      if (shouldBreak(done, left)) {
        const first = nextTally.filter((e) => e.pass === 1);
        setPause({
          done,
          left,
          good: first.filter((e) => e.r === "good").length,
          again: first.filter((e) => e.r === "again").length,
        });
      }
    }
  }

  // Xong bước xem từ mới: không ghi lịch/thống kê, hẹn tự kiểm tra sau INTRO_GAP thẻ
  function finishIntro() {
    const seen = [...introduced, current.id];
    const nextSession = insertRelearn(session, index, current.id, INTRO_GAP);
    setUndo({ intro: true, session, index, introduced, tally, relearn });
    setIntroduced(seen);
    setSession(nextSession);
    setIndex(index + 1);
    setShowAnswer(startsIntro(nextSession[index + 1], seen));
  }

  // Bay thẻ ra (thẻ kế tiếp nhô lên cùng lúc) rồi mới ghi kết quả
  function commit(rating) {
    if (swipe.leavingRef.current || !current || pause) return;
    // "Đã biết / Quá dễ": không dùng ở luyện tập và ở lượt hỏi lại
    if (rating === "known" && (practice || relearn.includes(current.id))) return;
    swipe.flyOut(rating === "again" ? "again" : "good");
    // sắp hiện màn hình nghỉ thì chưa đọc thẻ kế tiếp
    const relPass = !practice && relearn.includes(current.id);
    const willBreak = shouldBreak(
      tally.filter((e) => e.pass === 1).length + (relPass ? 0 : 1),
      session.length + (!practice && rating === "again" && !relPass ? 1 : 0) - (index + 1)
    );
    // Thẻ kế tiếp đã hiện sẵn phía sau: đọc luôn lúc vuốt
    if (((autoSpeak && enVi) || listen) && !willBreak) {
      const nid = session[index + 1];
      const nw = nid != null ? wordById.get(nid) : null;
      if (nw) {
        spokenRef.current = `${nid}-${index + 1}`;
        speak(nw.word);
      }
    }
    setTimeout(() => setRating(rating), 240);
  }

  // Hoàn tác thẻ vừa chấm: trả lại lịch ôn, thống kê và vị trí trong phiên
  function undoLast() {
    if (!undo || swipe.leavingRef.current) return;
    const u = undo;
    if (u.intro) {
      // hoàn tác bước xem từ mới: chỉ trả lại hàng đợi
      setUndo(null);
      setTally(u.tally || []);
      setRelearn(u.relearn || []);
      setIntroduced(u.introduced || []);
      setSession(u.session);
      setIndex(u.index);
      setShowAnswer(true);
      setToast("Đã hoàn tác thẻ vừa rồi");
      return;
    }
    if (u.logT) removeReview(u.id, u.logT); // bỏ dòng nhật ký của lượt vừa hoàn tác
    setProgress((p) => {
      const st = { ...(p.stats || {}) };
      if (u.day) st[u.today] = u.day;
      else delete st[u.today];
      if (u.practice) return { ...p, stats: st };
      const cs = { ...(p.cards || {}) };
      if (u.old) cs[u.id] = u.old;
      else delete cs[u.id];
      return { ...p, cards: cs, stats: st };
    });
    setUndo(null);
    setPause(null);
    setTally(u.tally || []);
    setRelearn(u.relearn || []);
    setIntroduced(u.introduced || []);
    setSession(u.session);
    setIndex(u.index);
    setShowAnswer(!u.practice && introOn && !u.old && !(u.introduced || []).includes(u.id));
    setTab("study");
    setToast("Đã hoàn tác thẻ vừa rồi");
  }

  // mode: "due" | "more" | "learned" | "last" | "all" | "hard"
  // "due" và "more" tính vào lịch ôn; các chế độ còn lại chỉ luyện tập.
  // Học một chủ đề (vùng trên Bản đồ chinh phục): thẻ đến hạn của chủ đề trước, rồi vài từ mới.
  // Tính như phiên học thật (đổi lịch FSRS), từ mới vẫn qua bước xem → tự kiểm tra.
  function topicIds(code) {
    const now = Date.now();
    const inTopic = deck.filter((w) => w.t === code);
    const due = inTopic
      .filter((w) => cards[w.id] && dueAt(cards[w.id]) <= now)
      .sort((a, b) => dueAt(cards[a.id]) - dueAt(cards[b.id]))
      .slice(0, TOPIC_REVIEW_MAX);
    const fresh = inTopic.filter((w) => !cards[w.id]).slice(0, TOPIC_NEW_MAX);
    return [...due, ...fresh].map((w) => w.id);
  }
  const startTopic = (code) => startStudy(`topic:${code}`);

  function startStudy(mode = "due") {
    let ids;
    if (mode === "more")
      ids = newWords
        .slice(0, Math.min(newLimit, newWords.length))
        .map((w) => w.id);
    else if (mode === "learned")
      ids = shuffle(deck.filter((w) => cards[w.id]).map((w) => w.id)).slice(
        0,
        PRACTICE_MAX
      );
    else if (mode === "last") ids = shuffle(lastIds);
    else if (mode === "all") ids = shuffle(deck.map((w) => w.id));
    else if (mode === "hard") ids = shuffle(hardIds);
    else if (mode.startsWith("topic:")) ids = topicIds(mode.slice(6));
    else ids = dueQueue.map((w) => w.id);
    if (!ids.length) {
      if (mode.startsWith("topic:")) setToast("Vùng này chưa có thẻ nào cần học hay ôn.");
      return;
    }
    const isPractice = ["learned", "last", "all", "hard"].includes(mode);
    // Đang trong cú chạm của người dùng: mở khóa âm thanh và tải sẵn vài từ đầu
    unlockAudio();
    ids.slice(0, 3).forEach((id) => preloadAudio(wordById.get(id)?.word));
    if (mode !== "last") setLastSession({ deckId, ids });
    setUndo(null);
    setRelearn([]);
    setIntroduced([]);
    setTally([]);
    setSummary(null);
    setPause(null);
    setMeta({ startedAt: Date.now(), mode });
    spokenRef.current = "";
    // Đọc luôn từ đầu tiên ngay trong cú chạm (iOS chỉ cho phát tiếng ở đây)
    const first = wordById.get(ids[0]);
    if ((listen || (autoSpeak && (enVi || startsIntro(ids[0], [], isPractice)))) && first) {
      spokenRef.current = `${ids[0]}-0`;
      speak(first.word);
    }
    setPractice(isPractice);
    setSession(ids);
    setIndex(0);
    setShowAnswer(startsIntro(ids[0], [], isPractice));
    swipe.resetSwipe();
    setTab("study");
  }

  function endSession() {
    setPause(null);
    setUndo(null);
    setRelearn([]);
    setIntroduced([]);
    setTally([]);
    setSummary(null);
    setSession([]);
    setIndex(0);
    setShowAnswer(false);
    swipe.resetSwipe();
  }

  // Người dùng bấm X giữa chừng: nếu đã chấm ít nhất một thẻ thì cho xem tổng kết phần đã học
  function finishEarly() {
    const done = tally.some((e) => e.pass === 1);
    const s = done
      ? summarizeSession({
          entries: tally,
          startedAt: meta.startedAt,
          endedAt: Date.now(),
          practice,
          early: true,
          mode: meta.mode,
        })
      : null;
    endSession();
    if (s) setSummary(s);
  }
  const dismissSummary = () => setSummary(null);

  const toggleDirection = () => {
    const next = DIRECTIONS[(DIRECTIONS.indexOf(direction) + 1) % DIRECTIONS.length];
    if (next === "listen") spokenRef.current = ""; // thẻ đang mở phải được đọc lại
    setDirection(next);
    setShowAnswer(false);
  };
  const toggleTyping = () => {
    localStorage.setItem(TYPING_KEY, typing ? "0" : "1");
    setTyping(!typing);
  };

  /* ---------- phím tắt (đăng ký một lần, luôn gọi bản handler mới nhất) ---------- */
  const keyRef = useRef(null);
  keyRef.current = (e) => {
    if (tab !== "study" || e.target.matches?.("input, select, textarea")) return;
    if (pause) {
      if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        setPause(null);
      }
      return;
    }
    if (!current) return;
    if (e.code === "Space") {
      e.preventDefault();
      setShowAnswer((v) => !v);
    }
    if (e.key === "ArrowLeft" || e.key === "1") commit("again");
    if (e.key === "ArrowRight" || e.key === "2") commit("good");
    if (e.key === "3") commit("known");
    if (e.key === "p" || e.key === "P") speak(current.word);
    if (e.key === "z" || e.key === "Z") undoLast();
  };
  useEffect(() => {
    const h = (e) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  /* ---------- âm thanh ---------- */
  // Tải sẵn thẻ hiện tại + 3 thẻ kế tiếp (chưa vào phiên thì tải đầu hàng đợi)
  useEffect(() => {
    if (voiceMode !== "human") return;
    if (current)
      for (let k = 0; k <= 3; k++)
        preloadAudio(wordById.get(session[index + k])?.word);
    else dueQueue.slice(0, 3).forEach((w) => preloadAudio(w.word));
  }, [current?.id, index, voiceMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tự đọc: Anh → Việt và Nghe → nghĩa đọc ngay khi thẻ hiện; Việt → Anh đọc khi lật ra đáp án
  useEffect(() => {
    if (tab !== "study" || !current || pause) return;
    if (!listen && !(autoSpeak && showEn)) return;
    const key = `${current.id}-${index}`;
    if (spokenRef.current === key) return; // đã đọc lúc vuốt / lúc bấm bắt đầu
    spokenRef.current = key;
    speak(current.word);
  }, [current?.id, index, autoSpeak, showEn, listen, tab, pause]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!autoSpeak || tab !== "study" || !current || showEn || listen || !showAnswer)
      return;
    speak(current.word);
  }, [showAnswer]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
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
    lastIds,
    sessionPct,
    swipe,
    summary,
    pause,
    resumeFromBreak: () => setPause(null),
    commit,
    undoLast,
    startStudy,
    endSession,
    startTopic,
    finishEarly,
    dismissSummary,
    toggleDirection,
    toggleTyping,
    reveal: () => setShowAnswer(true),
  };
}
