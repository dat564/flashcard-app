import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// base "./" → build chạy được ở bất kỳ đường dẫn nào
// (GitHub Pages dạng user.github.io/ten-repo/, thư mục con, hay tên miền riêng).
// https://vite.dev
export default defineConfig({
  // Terminal của VS Code trên Windows hay mở ở "c:\" (chữ thường); Vitest khi đó nạp hai bản của chính nó
  // và mọi test đều lỗi. Chuẩn hóa về đường dẫn thật ("C:\") để chạy ở đâu cũng được.
  root: realpathSync.native(fileURLToPath(new URL(".", import.meta.url))),
  base: "./",
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 900,
  },
  test: {
    // Test KHÔNG được đụng tới Supabase thật trong .env: xóa cấu hình và lưu trên trình duyệt giả lập.
    env: {
      VITE_SUPABASE_URL: "",
      VITE_SUPABASE_ANON_KEY: "",
      VITE_AUTH_ENABLED: "false",
    },
  },
});
