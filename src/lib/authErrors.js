export function translateAuthError(e) {
  const m = String(e?.message || e);
  if (/Invalid login credentials/i.test(m)) return "Email hoặc mật khẩu không đúng.";
  if (/already registered|already been registered/i.test(m)) return "Email này đã được đăng ký. Hãy đăng nhập.";
  if (/Email not confirmed/i.test(m)) return "Email chưa được xác nhận. Kiểm tra hộp thư.";
  if (/at least 6/i.test(m)) return "Mật khẩu cần ít nhất 6 ký tự.";
  if (/signups not allowed|signup is disabled/i.test(m)) return "Máy chủ đang tắt đăng ký tài khoản mới.";
  if (/rate limit/i.test(m)) return "Thử quá nhiều lần. Đợi một lúc rồi thử lại.";
  if (/Failed to fetch|NetworkError/i.test(m)) return "Không kết nối được máy chủ. Kiểm tra mạng.";
  return m;
}
