// @vitest-environment jsdom
// AuthGate: mở app từ bản trên máy không chờ mạng, rồi xác minh với máy chủ ở nền.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  session: null, // kết quả getSession: { data, error }
  check: { status: "approved", is_admin: false, device: "yes" },
  checkFails: false,
  onDevice: null, // cache trả về từ loadFromDevice
  refreshOk: true,
  calls: [],
}));

vi.mock("../src/lib/supabaseClient", () => ({
  isSyncConfigured: true,
  DEVICE_ID: "dev-1",
  supabase: {
    auth: {
      getSession: async () => {
        h.calls.push("getSession");
        return h.session;
      },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => h.calls.push("signOut"),
    },
  },
}));
vi.mock("../src/lib/device", () => ({
  sessionCheck: async () => {
    h.calls.push("sessionCheck");
    if (h.checkFails) throw new TypeError("Failed to fetch");
    return h.check;
  },
  claimDevice: async () => h.calls.push("claimDevice"),
  watchDevice: () => () => {},
}));
vi.mock("../src/lib/storageCloud", () => ({
  loadFromServer: async (uid) => h.calls.push(`loadFromServer:${uid}`),
  loadFromDevice: async (uid) => (h.calls.push(`loadFromDevice:${uid}`), h.onDevice),
  refreshFromServer: async () => (h.calls.push("refresh"), h.refreshOk),
  noteOffline: () => h.calls.push("noteOffline"),
  unloadStorage: () => h.calls.push("unload"),
  onSaveState: (cb) => (cb("saved"), () => {}),
  pendingKeptOnDevice: () => true,
}));
vi.mock("../src/lib/outbox", () => ({
  deleteSnapshot: async (uid) => h.calls.push(`deleteSnapshot:${uid}`),
}));
vi.mock("../src/lib/reminderRuntime", () => ({ clearReminderSnapshot() {}, setBadge() {} }));

import AuthGate from "../src/components/AuthGate";

const user = { id: "u1" };
const renderGate = () => render(<AuthGate><p>APP</p></AuthGate>);

beforeEach(() => {
  cleanup();
  localStorage.clear();
  h.session = { data: { session: { user } }, error: null };
  h.check = { status: "approved", is_admin: false, device: "yes" };
  h.checkFails = false;
  h.onDevice = { cards: {} };
  h.refreshOk = true;
  h.calls = [];
});

describe("AuthGate mở nhanh từ bản trên máy", () => {
  it("chưa từng vào app trên máy này: đi đường thường (tải từ máy chủ) và nhớ tài khoản", async () => {
    renderGate();
    expect(await screen.findByText("APP")).toBeTruthy();
    expect(h.calls).toContain("loadFromServer:u1");
    expect(h.calls.some((c) => c.startsWith("loadFromDevice"))).toBe(false);
    expect(localStorage.getItem("toeic-recall-last-uid")).toBe("u1");
  });

  it("đã có bản trên máy: vào app trước, rồi xác minh và làm mới ở nền", async () => {
    localStorage.setItem("toeic-recall-last-uid", "u1");
    renderGate();
    expect(await screen.findByText("APP")).toBeTruthy();
    expect(h.calls[0]).toBe("loadFromDevice:u1");
    await waitFor(() => expect(h.calls).toContain("refresh"));
    const order = ["getSession", "sessionCheck", "refresh"].map((c) => h.calls.indexOf(c));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(h.calls).not.toContain("loadFromServer:u1");
  });

  it("mất mạng ở nền: vẫn ở trong app, báo đang giữ trên máy", async () => {
    localStorage.setItem("toeic-recall-last-uid", "u1");
    h.checkFails = true;
    renderGate();
    expect(await screen.findByText("APP")).toBeTruthy();
    await waitFor(() => expect(h.calls).toContain("noteOffline"));
    expect(screen.getByText("APP")).toBeTruthy();
    expect(h.calls).not.toContain("refresh");
  });

  it("token hết hạn mà mất mạng (refresh lỗi mạng): không đăng xuất", async () => {
    localStorage.setItem("toeic-recall-last-uid", "u1");
    const err = Object.assign(new Error("Failed to fetch"), { name: "AuthRetryableFetchError" });
    h.session = { data: { session: null }, error: err };
    renderGate();
    await waitFor(() => expect(h.calls).toContain("noteOffline"));
    expect(screen.getByText("APP")).toBeTruthy();
    expect(h.calls.some((c) => c.startsWith("deleteSnapshot"))).toBe(false);
  });

  it("bị thiết bị khác chiếm: đăng xuất, xóa bản trên máy và quên tài khoản", async () => {
    localStorage.setItem("toeic-recall-last-uid", "u1");
    h.check = { ...h.check, device: "no" };
    renderGate();
    expect(await screen.findByText(/đăng nhập trên thiết bị khác/)).toBeTruthy();
    expect(screen.queryByText("APP")).toBeNull();
    expect(h.calls).toContain("deleteSnapshot:u1");
    expect(h.calls).not.toContain("refresh");
    expect(localStorage.getItem("toeic-recall-last-uid")).toBeNull();
  });

  it("phiên đã bị thu hồi (không còn session, không phải lỗi mạng): về màn đăng nhập", async () => {
    localStorage.setItem("toeic-recall-last-uid", "u1");
    h.session = { data: { session: null }, error: null };
    renderGate();
    expect(await screen.findByText(/Phiên đăng nhập đã hết hạn/)).toBeTruthy();
    expect(h.calls).toContain("deleteSnapshot:u1");
  });

  it("có tài khoản nhớ nhưng máy không còn bản lưu: đi đường thường", async () => {
    localStorage.setItem("toeic-recall-last-uid", "u1");
    h.onDevice = null;
    renderGate();
    expect(await screen.findByText("APP")).toBeTruthy();
    expect(h.calls).toContain("loadFromServer:u1");
  });
});
