import { useCallback, useMemo, useState, useEffect } from "react";
import { calcStreaks } from "./lib/stats";
import { configureSrs } from "./lib/srs";
import { todayKey } from "./lib/utils";
import { useProgress } from "./hooks/useProgress";
import { useTheme } from "./hooks/useTheme";
import { usePwaInstall } from "./hooks/usePwaInstall";
import { useSpeech } from "./hooks/useSpeech";
import { useDeck } from "./hooks/useDeck";
import { useStudySession } from "./hooks/useStudySession";
import { useQuiz } from "./hooks/useQuiz";
import { useReminder } from "./hooks/useReminder";
import { useSyncAdapter } from "./hooks/useSyncAdapter";
import { scheduleSync } from "./lib/sync";
import Nav from "./components/Nav";
import Toast from "./components/Toast";
import StudyTab from "./components/study/StudyTab";
import ExpeditionTab from "./components/ExpeditionTab";
import LibraryTab from "./components/LibraryTab";
import MineTab from "./components/MineTab";
import StatsTab from "./components/StatsTab";
import ExamTab from "./components/exam/ExamTab";
import PosTab from "./components/pos/PosTab";
import HomeMenu from "./components/HomeMenu";
import { useIsMobile } from "./hooks/useIsMobile";
import { ArrowLeft } from "lucide-react";
import "./styles/index.css";

export default function App() {
  const [progress, setProgress] = useProgress();
  const syncAdapter = useSyncAdapter(progress, setProgress);
  // Tự đồng bộ 15 giây sau lần chấm thẻ cuối (chưa đăng nhập / offline thì không làm gì)
  useEffect(() => {
    scheduleSync(syncAdapter, 15000);
  }, [progress.cards, syncAdapter]);
  const { theme, setTheme } = useTheme();
  const pwa = usePwaInstall();
  const speech = useSpeech();

  const isMobile = useIsMobile();
  const [tab, setTab] = useState(() =>
    window.matchMedia?.("(max-width: 760px)").matches ? "home" : "study"
  );

  const [toast, setToast] = useState("");
  const [examSeen, setExamSeen] = useState(false); // tab Luyện thi giữ nguyên trạng thái sau lần mở đầu tiên

  const SUB_TITLES = {
    study: "Học từ vựng",
    pos: "Luyện từ loại",
    expedition: "Thám hiểm",
    mine: "Từ của tôi",
  };
  const subPage = isMobile && SUB_TITLES[tab];
  const closeToast = useCallback(() => setToast(""), []);
  const [newLimit, setNewLimit] = useState(progress.settings?.newPerDay || 20);
  const [deckId, setDeckId] = useState(progress.settings?.activeDeck || "main");
  const today = todayKey();
  // Mức nhớ mục tiêu của FSRS (cài đặt). Gọi ngay trong lúc render để số ngày hiện
  // dưới nút luôn khớp; hàm không làm gì nếu giá trị không đổi.
  configureSrs({
    retention: progress.settings?.retention,
    weights: progress.settings?.fsrsWeights,
  });

  // Nhắc sao lưu: đã học ≥ 30 từ mà chưa xuất file lần nào hoặc đã quá 7 ngày
  const backupStale =
    Object.keys(progress.cards || {}).length >= 30 &&
    (!progress.lastExportAt ||
      Date.now() - progress.lastExportAt > 7 * 24 * 3600 * 1000);

  const data = useDeck({ progress, deckId, newLimit, today });
  const study = useStudySession({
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
  });
  const quizApi = useQuiz({
    data,
    setProgress,
    today,
    speech,
    tab,
    setToast,
    beforeStart: () => {
      study.endSession();
      setTab("study");
    },
  });
  const streak = useMemo(() => calcStreaks(progress.stats), [progress.stats]);
  const { week } = useReminder({ progress, setProgress, today, setToast });

  // Kết thúc mọi thứ đang chạy ở tab Học (phiên thẻ + quiz)
  const endAll = () => {
    study.endSession();
    quizApi.endQuiz();
  };
  const chooseDeck = (id) => {
    setDeckId(id);
    setProgress((p) => ({ ...p, settings: { ...p.settings, activeDeck: id } }));
    endAll();
  };

  // xoay máy / đổi cỡ cửa sổ sang desktop thì "home" không tồn tại → về Học
  useEffect(() => {
    if (!isMobile && tab === "home") setTab("study");
  }, [isMobile, tab]);

  useEffect(() => {
    if (tab === "exam") setExamSeen(true);
  }, [tab]);

  useEffect(() => {
    scheduleSync(syncAdapter, 1500);
  }, [syncAdapter]);
  return (
    <div className={`app${subPage ? " no-nav" : ""}`}>
      <Nav
        tab={tab}
        setTab={setTab}
        theme={theme}
        setTheme={setTheme}
        hidden={!!subPage}
      />
      {subPage && (
        <div className="subbar">
          <button onClick={() => setTab("home")}>
            <ArrowLeft size={18} /> Trang chủ
          </button>
          <b>{SUB_TITLES[tab]}</b>
        </div>
      )}

      <main className={`main ${tab === "study" ? "main-study" : ""}`}>
        {tab === "study" && (
          <StudyTab
            study={study}
            quizApi={quizApi}
            data={data}
            speech={speech}
            deckId={deckId}
            chooseDeck={chooseDeck}
            setTab={setTab}
            newLimit={newLimit}
            streak={streak}
            week={week}
            backupStale={backupStale}
            settings={progress.settings}
            applyPace={(n) => {
              setNewLimit(n);
              setProgress((p) => ({
                ...p,
                settings: { ...p.settings, newPerDay: n },
              }));
            }}
          />
        )}
        {tab === "expedition" && (
          <ExpeditionTab
            progress={progress}
            setProgress={setProgress}
            speak={speech.speak}
          />
        )}
        {(tab === "exam" || examSeen) && (
          <div hidden={tab !== "exam"}>
            <ExamTab
              active={tab === "exam"}
              progress={progress}
              setProgress={setProgress}
              speech={speech}
              setToast={setToast}
            />
          </div>
        )}
        {tab === "home" && (
          <HomeMenu
            setTab={setTab}
            theme={theme}
            setTheme={setTheme}
            dueCount={data.reviewCount}
            streak={streak.cur}
          />
        )}
        {tab === "pos" && <PosTab setProgress={setProgress} speech={speech} />}
        {tab === "library" && (
          <LibraryTab cards={data.cards} speak={speech.speak} />
        )}
        {tab === "mine" && (
          <MineTab
            lists={data.lists}
            cards={data.cards}
            isLearned={data.isLearned}
            deckId={deckId}
            setProgress={setProgress}
            setToast={setToast}
            chooseDeck={chooseDeck}
            setTab={setTab}
            speak={speech.speak}
          />
        )}
        {tab === "stats" && (
          <StatsTab
            syncAdapter={syncAdapter}
            progress={progress}
            setProgress={setProgress}
            data={data}
            speech={speech}
            theme={theme}
            setTheme={setTheme}
            pwa={pwa}
            streak={streak}
            week={week}
            newLimit={newLimit}
            setNewLimit={setNewLimit}
            today={today}
            setToast={setToast}
            endSession={endAll}
            onStudyTopic={study.startTopic}
          />
        )}
      </main>

      <Toast message={toast} onClose={closeToast} />
    </div>
  );
}
