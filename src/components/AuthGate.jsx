import { useCallback, useEffect, useRef, useState } from "react";
import { Brain } from "lucide-react";
import { supabase, isSyncConfigured, DEVICE_ID } from "../lib/supabaseClient";
import { claimDevice, sessionCheck, watchDevice } from "../lib/device";
import { loadFromServer, unloadStorage, onSaveState } from "../lib/storageCloud";
import { freshProgress } from "../lib/storage";
import { clearReminderSnapshot, setBadge } from "../lib/reminderRuntime";
import { translateAuthError } from "../lib/authErrors";
import "../styles/auth.css";

const CHECK_MS = 60 * 1000;
const MSG = {
  pending: "Tài khoản đang chờ quản trị viên duyệt. Bạn sẽ đăng nhập được sau khi được duyệt.",
  rejected: "Tài khoản này không được duyệt hoặc đã bị thu hồi quyền truy cập.",
  kicked: "Tài khoản vừa được đăng nhập trên thiết bị khác nên thiết bị này đã bị đăng xuất.",
};

function SaveBanner() {
  const [s, setS] = useState("saved");
  useEffect(() => onSaveState(setS), []);
  if (s !== "error") return null;
  return (
    <div className="save-banner" role="alert">
      Chưa lưu được tiến độ lên máy chủ (mất mạng?). Đừng đóng trang, app sẽ tự thử lại.
    </div>
  );
}

// Bắt buộc đăng nhập + được admin duyệt mới vào được app. Mỗi tài khoản chỉ dùng trên một thiết bị.
// Dữ liệu học nằm trên tài khoản: nạp từ máy chủ sau khi đăng nhập, xóa khỏi bộ nhớ khi đăng xuất.
export default function AuthGate({ children }) {
  const [status, setStatus] = useState("loading"); // loading | in | out | offline
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyText, setBusyText] = useState("");
  const [msg, setMsg] = useState("");
  const [info, setInfo] = useState(false); // true = thông báo trung tính, false = lỗi
  const claiming = useRef(false);
  const userRef = useRef(null);

  const dropSession = useCallback(async (text, neutral = false) => {
    userRef.current = null;
    unloadStorage();
    setMsg(text);
    setInfo(neutral);
    setStatus("out");
    await supabase.auth.signOut({ scope: "local" }).catch(() => {}); // chỉ máy này, không thu hồi phiên máy mới
  }, []);

  // Kiểm tra quyền + thiết bị, rồi nạp dữ liệu. Trả về null nếu vào được, hoặc nội dung lý do không vào được.
  const enter = useCallback(async (user, takeover, onProgress) => {
    const c = await sessionCheck();
    if (c.status === "pending") return { text: MSG.pending, neutral: true };
    if (c.status !== "approved") return { text: MSG.rejected };
    if (c.device === "no" && !takeover) return { text: MSG.kicked };
    if (takeover || c.device === "none") await claimDevice();
    onProgress?.("Đang tải dữ liệu học…");
    await loadFromServer(user.id, freshProgress);
    return null;
  }, []);

  const boot = useCallback(async () => {
    setStatus("loading");
    try {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!user) return setStatus("out");
      userRef.current = user;
      const fail = await enter(user, false);
      if (fail) await dropSession(fail.text, fail.neutral);
      else setStatus("in");
    } catch (e) {
      setMsg(translateAuthError(e));
      setInfo(false);
      setStatus("offline");
    }
  }, [enter, dropSession]);

  const verify = useCallback(async () => {
    if (claiming.current || !userRef.current) return;
    try {
      const c = await sessionCheck();
      if (claiming.current || !userRef.current) return;
      if (c.status !== "approved") await dropSession(c.status === "pending" ? MSG.pending : MSG.rejected, c.status === "pending");
      else if (c.device === "no") await dropSession(MSG.kicked);
      else if (c.device === "none") await claimDevice();
    } catch {
      /* mất mạng: giữ nguyên, lần sau thử lại */
    }
  }, [dropSession]);

  useEffect(() => {
    if (!isSyncConfigured) return undefined;
    boot();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        userRef.current = null;
        unloadStorage();
        setStatus((s) => (s === "offline" ? s : "out"));
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [boot]);

  // Đã đăng xuất / bị đá ra: máy này không được nhắc học cho tài khoản cũ nữa
  useEffect(() => {
    if (status !== "out") return;
    clearReminderSnapshot();
    setBadge(0);
  }, [status]);

  useEffect(() => {
    if (status !== "in" || !userRef.current) return undefined;
    const onVisible = () => document.visibilityState === "visible" && verify();
    const id = setInterval(verify, CHECK_MS);
    window.addEventListener("online", verify);
    document.addEventListener("visibilitychange", onVisible);
    const stop = watchDevice(userRef.current.id, (deviceId) => {
      if (deviceId && deviceId !== DEVICE_ID && !claiming.current) dropSession(MSG.kicked);
    });
    return () => {
      clearInterval(id);
      window.removeEventListener("online", verify);
      document.removeEventListener("visibilitychange", onVisible);
      stop();
    };
  }, [status, verify, dropSession]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setBusyText(mode === "signup" ? "Đang tạo tài khoản…" : "Đang xác thực tài khoản…");
    setMsg("");
    claiming.current = true;
    try {
      const res =
        mode === "signup"
          ? await supabase.auth.signUp({ email, password })
          : await supabase.auth.signInWithPassword({ email, password });
      if (res.error) throw res.error;
      const user = res.data.session?.user;
      if (!user) {
        setInfo(true);
        setMsg("Đã đăng ký. Hãy chờ quản trị viên duyệt rồi đăng nhập lại.");
        return;
      }
      userRef.current = user;
      setBusyText("Đang kiểm tra quyền truy cập…");
      const fail = await enter(user, true, setBusyText); // đăng nhập mới = chiếm thiết bị, đá máy cũ ra
      if (fail) {
        await dropSession(
          mode === "signup" ? "Đã đăng ký. " + MSG.pending : fail.text,
          fail.neutral
        );
        return;
      }
      setPassword("");
      setStatus("in");
    } catch (err) {
      userRef.current = null;
      unloadStorage();
      setInfo(false);
      setMsg(translateAuthError(err));
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    } finally {
      claiming.current = false;
      setBusy(false);
      setBusyText("");
    }
  };

  if (!isSyncConfigured)
    return (
      <div className="auth-gate">
        <div className="auth-gate-card">
          <h2>Chưa cấu hình máy chủ</h2>
          <p className="auth-hint">
            Thêm VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY vào file .env, rồi khởi động lại.
          </p>
        </div>
      </div>
    );

  if (status === "in")
    return (
      <>
        {children}
        <SaveBanner />
      </>
    );

  if (status === "loading")
    return (
      <div className="auth-boot" role="status" aria-live="polite">
        <img
          className="auth-boot-logo"
          src={`${import.meta.env.BASE_URL}icon-192.png`}
          width="84"
          height="84"
          alt=""
        />
        <h1>TOEIC Recall</h1>
        <p>Đang tải dữ liệu của bạn…</p>
        <div className="auth-boot-bar" aria-hidden="true"><i /></div>
      </div>
    );

  if (status === "offline")
    return (
      <div className="auth-gate">
        <div className="auth-gate-card">
          <h2>Không tải được dữ liệu</h2>
          <p className="auth-hint">
            Dữ liệu học nằm trên tài khoản nên cần có mạng để vào app. Kiểm tra kết nối rồi thử lại.
          </p>
          {msg && <p className="auth-msg err" role="alert">{msg}</p>}
          <button type="button" className="auth-btn primary" onClick={boot}>Thử lại</button>
          <button type="button" className="auth-link"
                  onClick={() => supabase.auth.signOut({ scope: "local" }).then(() => { setMsg(""); setStatus("out"); })}>
            Đăng xuất
          </button>
        </div>
      </div>
    );

  return (
    <div className="auth-gate">
      <form className="auth-gate-card" onSubmit={submit}>
        <div className="auth-gate-brand">
          <span className="logo">
            <Brain size={20} />
          </span>
          <b>TOEIC Recall</b>
        </div>
        <h2>{mode === "signup" ? "Đăng ký tài khoản" : "Đăng nhập để học"}</h2>
        <p className="auth-hint">
          Tài khoản mới cần được quản trị viên duyệt mới vào được. Mỗi tài khoản chỉ dùng được trên một thiết
          bị; đăng nhập ở máy mới sẽ đăng xuất máy cũ.
        </p>
        <div className="auth-form">
          <label>
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                   autoComplete="email" required />
          </label>
          <label>
            Mật khẩu
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                   autoComplete={mode === "signup" ? "new-password" : "current-password"}
                   minLength={6} required />
          </label>
        </div>
        <button type="submit" className="auth-btn primary" disabled={busy}>
          {busy && <span className="auth-spinner small" aria-hidden="true" />}
          {busy ? busyText || "Đang xử lý…" : mode === "signup" ? "Đăng ký" : "Đăng nhập"}
        </button>
        {busy && <p className="auth-loading-text" role="status" aria-live="polite">{busyText}</p>}
        <button type="button" className="auth-link"
                onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setMsg(""); }}>
          {mode === "signup" ? "Đã có tài khoản? Đăng nhập" : "Chưa có tài khoản? Đăng ký"}
        </button>
        {msg && (
          <p className={`auth-msg ${info ? "ok" : "err"}`} role={info ? "status" : "alert"}>
            {msg}
          </p>
        )}
      </form>
    </div>
  );
}
