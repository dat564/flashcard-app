import React from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { loadWords } from "./lib/words";
import { initStorage } from "./lib/storage";
import { requestPersistence } from "./lib/persist";
import { AUTH_ENABLED } from "./lib/authConfig";
import AuthGate from "./components/AuthGate";

const root = document.getElementById("root");
const splash = document.getElementById("splash"); // màn hình chờ vẽ sẵn trong index.html

function hideSplash() {
  if (!splash) return;
  splash.classList.add("hide");
  setTimeout(() => splash.remove(), 450);
}

function fontsReady(maxMs = 1500) {
  const link = document.getElementById("gfonts");
  const cssLoaded = new Promise((res) => {
    if (!link || link.dataset.done) return res();
    link.addEventListener("load", res, { once: true });
    link.addEventListener("error", res, { once: true });
  });
  const nextFrames = () =>
    new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const loaded = cssLoaded.then(nextFrames).then(() => document.fonts?.ready);
  return Promise.race([loaded, new Promise((r) => setTimeout(r, maxMs))]).catch(
    () => {}
  );
}

function start() {
  return Promise.all([loadWords(), initStorage(), import("./App.jsx")]).then(
    ([, , { default: App }]) => {
      createRoot(root).render(
        <React.StrictMode>
          {AUTH_ENABLED ? (
            <AuthGate>
              <App />
            </AuthGate>
          ) : (
            <App />
          )}
        </React.StrictMode>
      );
      fontsReady().then(() =>
        requestAnimationFrame(() => requestAnimationFrame(hideSplash))
      );
    }
  );
}

function showError(err) {
  console.error("Không khởi động được app:", err);
  if (!splash) {
    root.textContent = "Không tải được dữ liệu từ vựng. Hãy tải lại trang.";
    return;
  }
  splash.classList.add("error");
  document.getElementById("retry").onclick = () => {
    splash.classList.remove("error");
    start().catch(showError);
  };
}

start().catch(showError);

window.addEventListener("pointerdown", () => requestPersistence(), {
  once: true,
});
