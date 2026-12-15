import { useEffect, useRef, useState } from "react";
import {
  VOICE_KEY,
  RATE_KEY,
  MODE_KEY,
  AUTO_KEY,
} from "../lib/constants";
import {
  audioEls,
  getHumanAudio,
  peekHumanAudio,
  pickVoice,
  scoreVoice,
  unlockAudio,
} from "../lib/audio";

export function useSpeech() {
  const [voices, setVoices] = useState([]);
  const [voiceURI, setVoiceURI] = useState(
    () => localStorage.getItem(VOICE_KEY) || ""
  );
  const [rate, setRate] = useState(
    () => +(localStorage.getItem(RATE_KEY) || 0.9)
  );
  const [voiceMode, setVoiceMode] = useState(
    () => localStorage.getItem(MODE_KEY) || "human"
  );
  const [autoSpeak, setAutoSpeak] = useState(
    () => localStorage.getItem(AUTO_KEY) !== "0"
  );
  const audioRef = useRef(null);
  const speakSeq = useRef(0); // đánh số lần đọc để bỏ qua lần cũ đến muộn

  useEffect(() => {
    localStorage.setItem(VOICE_KEY, voiceURI);
    localStorage.setItem(RATE_KEY, String(rate));
    localStorage.setItem(MODE_KEY, voiceMode);
    localStorage.setItem(AUTO_KEY, autoSpeak ? "1" : "0");
  }, [voiceURI, rate, voiceMode, autoSpeak]);

  // Mở khóa âm thanh ở lần chạm / phím đầu tiên trên trang
  useEffect(() => {
    const h = () => unlockAudio();
    window.addEventListener("pointerdown", h, { once: true });
    window.addEventListener("keydown", h, { once: true });
    return () => {
      window.removeEventListener("pointerdown", h);
      window.removeEventListener("keydown", h);
    };
  }, []);

  // Danh sách giọng nạp muộn trên Chrome/Edge: phải nghe voiceschanged
  useEffect(() => {
    const sy = window.speechSynthesis;
    if (!sy) return;
    const load = () =>
      setVoices(sy.getVoices().filter((v) => scoreVoice(v) >= 0));
    load();
    sy.addEventListener?.("voiceschanged", load);
    return () => sy.removeEventListener?.("voiceschanged", load);
  }, []);

  const lastTts = useRef({ text: "", t: 0 });
  const ttsSeq = useRef(0); // lần đọc mới nhất thắng
  const cancelAt = useRef(0);
  const cancelTts = () => {
    const sy = window.speechSynthesis;
    if (!sy) return;
    sy.cancel();
    cancelAt.current = Date.now();
  };
  const speakBrowser = (text) => {
    const sy = window.speechSynthesis;
    if (!sy) return;
    // Chrome/Android: cancel() rồi speak() liền nhau có thể làm câu cũ vẫn được đọc → đọc đúp.
    // Cùng một nội dung gọi lại trong 400 ms thì bỏ qua.
    const now = Date.now();
    if (lastTts.current.text === text && now - lastTts.current.t < 400) return;
    lastTts.current = { text, t: now };
    const id = ++ttsSeq.current;
    const justCancelled = now - cancelAt.current < 30;
    const busy = !!(sy.speaking || sy.pending);
    // speak() ngay sau cancel() thì Chrome hay "nuốt" câu mới (không đọc gì): đợi một nhịp ngắn
    const begin = (retried) => {
      if (id !== ttsSeq.current) return; // đã có lần đọc mới hơn
      if (sy.paused) sy.resume?.(); // Chrome đôi khi kẹt ở trạng thái tạm dừng
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice(voices, voiceURI);
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      } else u.lang = "en-US";
      u.rate = rate;
      let started = false;
      u.onstart = () => (started = true);
      sy.speak(u);
      // Sau ~0,9 giây không bắt đầu và trình duyệt cũng không đang đọc / xếp hàng gì → câu bị nuốt: thử lại đúng 1 lần.
      // (Chỉ khi báo rõ speaking === false && pending === false.)
      if (!retried)
        setTimeout(() => {
          if (started || id !== ttsSeq.current) return;
          if (sy.speaking === false && sy.pending === false) {
            sy.cancel();
            setTimeout(() => begin(true), 50);
          }
        }, 900);
    };
    if (busy) {
      sy.cancel();
      cancelAt.current = now;
      setTimeout(() => begin(false), 50);
    } else if (justCancelled) setTimeout(() => begin(false), 50);
    else begin(false);
  };

  // Phát ngay nếu âm thanh đã tải sẵn; chưa có thì hỏi từ điển.
  // Chờ quá 0,8 giây thì đọc tạm bằng giọng trình duyệt.
  // Mỗi lần đọc dùng MỘT phần tử Audio mới (phần tử tải sẵn chỉ dùng một lần): tái sử dụng phần tử đã
  // phát xong hoặc đã lỗi khiến từ lặp lại (thẻ hỏi lại, từ gặp lại) im lặng trên một số trình duyệt.
  // Nếu file lỗi hoặc không bắt đầu phát trong ~1,5 giây thì tự chuyển sang giọng trình duyệt.
  const speak = (text) => {
    const seq = ++speakSeq.current;
    audioRef.current?.pause();
    cancelTts();
    if (voiceMode !== "human") return speakBrowser(text);
    const key = text.toLowerCase().trim();
    const current = () => seq === speakSeq.current;
    // Mỗi lần bấm chỉ được nghe MỘT nguồn: file mp3 HOẶC giọng trình duyệt, không bao giờ cả hai.
    //   pending → audio   : mp3 đã bắt đầu phát (không bao giờ chuyển sang giọng trình duyệt nữa)
    //   pending → browser : mp3 lỗi / quá chậm → đọc bằng giọng trình duyệt đúng 1 lần,
    //                       mp3 nào đến muộn sau đó sẽ bị dừng ngay
    // Trước đây sự kiện lỗi, play() bị từ chối và bộ đếm giờ đều có thể gọi giọng trình duyệt,
    // nên một từ bị đọc 2 lần (và mp3 đến muộn còn chồng lên giọng trình duyệt).
    const play = (a) => {
      let state = "pending";
      let timer = 0;
      const toBrowser = () => {
        if (state !== "pending" || !current()) return;
        state = "browser";
        clearTimeout(timer);
        a.pause();
        speakBrowser(text);
      };
      timer = setTimeout(toBrowser, 1500);
      a.playbackRate = rate;
      a.onplaying = () => {
        if (state === "browser" || !current()) return a.pause(); // đến muộn: bỏ
        state = "audio";
        clearTimeout(timer);
      };
      a.onerror = toBrowser;
      audioRef.current = a;
      try {
        a.play().catch(toBrowser);
      } catch {
        toBrowser();
      }
    };
    const pre = audioEls.get(key);
    audioEls.delete(key); // đã dùng: lần sau (từ lặp lại) sẽ tạo phần tử mới
    if (pre && !pre.error) return play(pre);
    // Quyết định nguồn NGAY, không chờ mạng: đã biết file thì phát; chắc chắn không có thì đọc bằng giọng trình duyệt;
    // chưa biết (từ ngoài kho, lần đầu) thì đọc bằng giọng trình duyệt luôn và tra từ điển ngầm để lần sau có giọng người.
    const known = peekHumanAudio(text);
    if (known) return play(new Audio(known));
    if (known === undefined) getHumanAudio(text);
    speakBrowser(text);
  };

  return {
    voices,
    voiceURI,
    setVoiceURI,
    rate,
    setRate,
    voiceMode,
    setVoiceMode,
    autoSpeak,
    setAutoSpeak,
    speak,
    speakBrowser,
  };
}
