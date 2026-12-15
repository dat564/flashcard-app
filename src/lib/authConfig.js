// Mặc định bật: màn đăng nhập + lưu tiến độ lên tài khoản (Supabase).
// Đặt VITE_AUTH_ENABLED=false trong .env để bỏ qua đăng nhập, lưu tiến độ ngay trên trình duyệt (localStorage).
export const AUTH_ENABLED = import.meta.env.VITE_AUTH_ENABLED !== "false";
