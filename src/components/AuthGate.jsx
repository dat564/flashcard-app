import { useCallback, useEffect, useRef, useState } from "react";
import { Brain } from "lucide-react";
import { supabase, isSyncConfigured, STORAGE_KEY, DEVICE_ID } from "../lib/supabaseClient";
import { claimDevice, deviceStatus, watchDevice } from "../lib/device";
import { translateAuthError } from "../lib/authErrors";
import "../styles/auth.css";

const CHECK_MS = 60 * 1000;
const KICKED = "Tài khoản vừa được đăng nhập trên thiết bị khác nên thiết bị này đã bị đăng xuất.";

// Người dùng đã lưu trong localStorage: dùng khi mất mạng để vẫn học được (app học offline)
const storedUser = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null")?.user ?? null;
  } catch {
    return null;
  }
};

// Bắt buộc đăng nhập mới vào được app; mỗi tài khoản chỉ dùng được trên một thiết bị.
export default function AuthGate({ children }) {
  const [status, setStatus] = useState("loading"); // loading | in | out
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const claiming = useRef(false); // đang đăng nhập/chiếm thiết bị: tạm dừng kiểm tra để khỏi tự đá mình
  const userRef = useRef(null);

  const kickedOut = useCallback(async (text) => {
    userRef.current = null;
    setMsg(text);
    setStatus("out");
    // scope "local": chỉ đăng xuất máy này, KHÔNG thu hồi phiên của máy mới
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  }, []);

  const verify = useCallback(async () => {
    if (claiming.current || !userRef.current) return;
    try {
      const s = await deviceStatus();
      if (claiming.current || !userRef.current) return;
      if (s === "no") await kickedOut(KICKED);
      else if (s === "none") await claimDevice();
    } catch {
      /* mất mạng hoặc lỗi tạm: giữ nguyên, lần kiểm tra sau sẽ thử lại */
    }
  }, [kickedOut]);

  // Khởi động: khôi phục phiên đã lưu
  useEffect(() => {
    if (!isSyncConfigured) return undefined;
    let off = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (off) return;
      userRef.current = data.session?.user ?? (navigator.onLine ? null : storedUser());
      if (!userRef.current) return setStatus("out");
      await verify(); // đã bị máy khác chiếm → bị đăng xuất ngay, không vào app
      if (!off && userRef.current) setStatus("in");
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_OUT") {
        userRef.current = null;
        setStatus("out");
      } else if (s?.user) userRef.current = s.user;
    });
    return () => {
      off = true;
      sub.subscription.unsubscribe();
    };
  }, [verify]);

  // Khi đã vào app: kiểm tra định kỳ, khi quay lại tab, khi có mạng, và nghe thời gian thực
  useEffect(() => {
    if (status !== "in" || !userRef.current) return undefined;
    const onVisible = () => document.visibilityState === "visible" && verify();
    const id = setInterval(verify, CHECK_MS);
    window.addEventListener("online", verify);
    document.addEventListener("visibilitychange", onVisible);
    const stop = watchDevice(userRef.current.id, (deviceId) => {
      if (deviceId && deviceId !== DEVICE_ID && !claiming.current) kickedOut(KICKED);
    });
    return () => {
      clearInterval(id);
      window.removeEventListener("online", verify);
      document.removeEventListener("visibilitychange", onVisible);
      stop();
    };
  }, [status, verify, kickedOut]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    claiming.current = true;
    try {
      const res =
        mode === "signup"
          ? await supabase.auth.signUp({ email, password })
          : await supabase.auth.signInWithPassword({ email, password });
      if (res.error) throw res.error;
      if (!res.data.session) {
        setMsg("Đã đăng ký. Kiểm tra email để xác nhận rồi đăng nhập.");
        return;
      }
      await claimDevice(); // chiếm thiết bị: máy đang đăng nhập khác sẽ bị đá ra
      userRef.current = res.data.session.user;
      setPassword("");
      setStatus("in");
    } catch (err) {
      setMsg(translateAuthError(err));
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    } finally {
      claiming.current = false;
      setBusy(false);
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

  if (status === "in") return children;

  if (status === "loading")
    return (
      <div className="auth-gate">
        <p className="auth-hint">Đang kiểm tra đăng nhập…</p>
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
        <h2>{mode === "signup" ? "Tạo tài khoản" : "Đăng nhập để học"}</h2>
        <p className="auth-hint">
          Cần đăng nhập để sử dụng. Mỗi tài khoản chỉ dùng được trên một thiết bị; đăng nhập ở máy mới sẽ
          đăng xuất máy cũ.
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
          {busy ? "Đang xử lý…" : mode === "signup" ? "Đăng ký" : "Đăng nhập"}
        </button>
        <button type="button" className="auth-link"
                onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setMsg(""); }}>
          {mode === "signup" ? "Đã có tài khoản? Đăng nhập" : "Chưa có tài khoản? Đăng ký"}
        </button>
        {msg && <p className="auth-msg err" role="alert">{msg}</p>}
      </form>
    </div>
  );
}
