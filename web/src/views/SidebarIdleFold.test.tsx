// @vitest-environment jsdom
// By machine folds what has nothing going on as the phone's list does (iOS ChatsView agentRows / expandedIdle): a busy
// space's idle rows behind "N more idle", the quiet spaces under Idle spaces, and either opened for this visit only.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seedAgentsDisplay } from "../lib/agents-display";
const v2TreeLoaded = vi.hoisted(() => vi.fn());
vi.mock("../features/todos/board-sidebar-tree", async (load) => {
  v2TreeLoaded();
  return load();
});
// jsdom has no matchMedia (the sidebar's modules read it when they load) and no ResizeObserver (its highlight)
vi.hoisted(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as typeof window.matchMedia;
});
import { t } from "../i18n";
import { filterAgentList, resetAgentListFilters } from "../lib/agent-list-filters";
import { connect, getState, patchAssistant, refresh, reset, upsertSession } from "../lib/store";
import type { Todo } from "../lib/todos";
import type { Machine, Session } from "../lib/types";
import { Icon, type IconName } from "../ui/icons";
import { Sidebar } from "./Sidebar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  constructor() {
    FakeSocket.all.push(this);
  }
  send() {}
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  push(msg: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}

const mac: Machine = { id: "mac", name: "工作电脑", online: true };
const agent: Session = { machine_id: "mac", session_id: "s1", title: "改发布脚本", cwd: "/code/weather", status: "working", state: "working" };
const todo: Todo = { id: "td1", title: "天气 App 发 1.3 版", created_at: "2026-11-05T00:00:00Z", updated_at: "2026-11-05T00:00:00Z", agents: [{ machine_id: "mac", session_id: "s1", linked_at: "2026-11-05T00:00:00Z" }] };

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
/** fetch for a hub with `mac` and its one agent; GET /todos answers with `todos`. */
const hub = (todos: () => Promise<Response>) =>
  vi.fn((url: string) => {
    if (new URL(url, "http://hub").pathname.endsWith("/api/v1/todos")) return todos();
    if (url.endsWith("/api/v1/sessions")) return json({ sessions: [agent] });
    if (url.endsWith("/api/v1/machines")) return json({ machines: [mac] });
    return json({});
  });

let host: HTMLDivElement;
let root: Root;
const flush = async () => {
  await act(async () => { await vi.dynamicImportSettled(); });
  for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
};
const grouping = () => host.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Agent 分组"]')!;
const segments = () => [...grouping().querySelectorAll<HTMLButtonElement>('[role="radio"]')];
const checked = () => segments().find((b) => b.getAttribute("aria-checked") === "true")?.getAttribute("aria-label");
// the Agents block's body: the segments, the quick filter and the groups (the personal agents' Loading... is elsewhere)
const agentsBlock = () => grouping().closest<HTMLElement>("[data-sidebar-agents]")!;
const render = async () => {
  act(() => root.render(<Sidebar route={{ name: "home" }} onSearch={() => {}} onNewAgent={() => {}} />));
  await flush();
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  reset();
  // Settings › Agents: the Filter is on for these tests (it is off until the hub says so)
  seedAgentsDisplay({ show_botmux: true, configured: true, show_filter: true });
  resetAgentListFilters();
  FakeSocket.all = [];
  vi.stubGlobal("WebSocket", FakeSocket);
  history.replaceState(null, "", "/");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  reset();
  resetAgentListFilters();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("按机器 folds what has nothing going on", () => {
  it("keeps a busy space's idle rows and the quiet spaces behind one line, opened for this visit only", async () => {
    localStorage.setItem("persona.agentGrouping", "machine");
    const placed = (id: string, space: string, state: "working" | "idle", slot: number): Session => ({
      machine_id: "mac", session_id: id, title: `title-${id}`, cwd: `/${space}`, status: state, state,
      updated_at: "2026-01-01T01:00:00Z", space_id: space, space_name: space, space_index: space === "alpha" ? 0 : 1,
      slot_id: `${space}-tab-${slot}`, slot_index: slot,
    });
    const sessions = [placed("a1", "alpha", "working", 0), placed("a2", "alpha", "idle", 1), placed("a3", "alpha", "idle", 2), placed("b1", "beta", "idle", 0)];
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      const path = new URL(url, "http://hub.example.com").pathname;
      const body = path.endsWith("/sessions") ? { sessions } : path.endsWith("/machines") ? { machines: [mac] } : {};
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } }));
    }));
    await refresh();
    await render();
    const block = () => host.querySelector<HTMLElement>("[data-sidebar-agents]")!;
    // each agent is its own tab here, so its row is the tab's link
    const row = (id: string) => [...block().querySelectorAll("a")].find((a) => a.textContent?.includes(`title-${id}`)) ?? null;
    const fold = () => block().querySelector<HTMLButtonElement>("[data-idle-fold]");
    const idleSpaces = () => [...block().querySelectorAll<HTMLButtonElement>("button[aria-expanded]")].find((b) => b.textContent?.includes(t("sidebar.idle_spaces", { count: 1 })));

    // the working agent shows; its space's two idle ones are one line naming them; beta, all idle, is under Idle spaces
    expect(row("a1")).not.toBeNull();
    expect(row("a2")).toBeNull();
    expect(row("a3")).toBeNull();
    expect(fold()?.textContent).toContain(t("sidebar.more_idle", { count: 2 }));
    expect(fold()?.textContent).toContain("title-a2");
    expect(row("b1")).toBeNull();
    expect(idleSpaces()?.getAttribute("aria-expanded")).toBe("false");

    await act(async () => fold()!.click());
    await act(async () => idleSpaces()!.click());
    await flush();
    expect(row("a2")).not.toBeNull();
    expect(row("a3")).not.toBeNull();
    expect(fold()?.textContent).toContain(t("sidebar.hide_idle", { count: 2 }));
    expect(row("b1")).not.toBeNull();
    // nothing kept in the browser: the next load starts folded again
    expect(Object.keys(localStorage).filter((k) => k.startsWith("fold:") && k.includes("idle"))).toEqual([]);

    // drawn again in the same visit (another page and back), what was opened stays open
    act(() => root.unmount());
    root = createRoot(host);
    await render();
    expect(row("a2")).not.toBeNull();
    expect(row("b1")).not.toBeNull();

    await act(async () => fold()!.click());
    await flush();
    expect(row("a2")).toBeNull();
    expect(fold()?.textContent).toContain(t("sidebar.more_idle", { count: 2 }));
  });
});
