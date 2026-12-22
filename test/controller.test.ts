import { test } from "node:test";
import assert from "node:assert/strict";
import type { Context } from "@opencode/plugin/tui/context";
import { setupAvisos } from "../controller.ts";

function fixture(previous?: any) {
  const handlers = new Map<string, Set<(event: any) => void>>();
  const notices: any[] = [], toasts: any[] = [], layers: any[] = [], choices: string[] = [];
  const settings = previous?.settings ?? { enabled: true, sound: true, done: true, permission: true, question: true };
  const memory = previous?.memory ?? { seen: [], terminal: [] };
  const sessions: Record<string, any> = {
    root: { id: "root", projectID: "project", title: "PRIVATE_CHAT", location: { directory: "PRIVATE_PATH" } },
    child: { id: "child", parentID: "root", projectID: "project" },
  };
  const status: Record<string, string> = {}, permissions: Record<string, any[]> = {}, forms: Record<string, any[]> = {};
  let active = 0, maximumActive = 0, fail = false;
  const menus: any[] = [];
  const context = {
    storage: { store: () => [settings, async (fn: any) => fn(settings)], memory: () => [memory, (fn: any) => fn(memory)] },
    data: { on: (type: string, handler: any) => { if (!handlers.has(type)) handlers.set(type, new Set()); handlers.get(type)!.add(handler); return () => handlers.get(type)!.delete(handler); },
      session: { get: (id: string) => sessions[id], root: (id: string) => id === "child" ? "root" : id,
        family: () => ["root", "child"], status: (id: string) => status[id] ?? "idle",
        permission: { list: (id: string) => permissions[id] }, form: { list: (id: string) => forms[id] } },
      project: { get: () => ({ name: "Proyecto" }) } },
    keymap: { layer: (fn: any) => layers.push(fn()) },
    ui: { dialog: { select: async (options: any) => { menus.push(options); return choices.shift(); }, clear: () => {} }, toast: { show: (value: any) => toasts.push(value) } },
    client: new Proxy({}, { get() { throw new Error("No network or model calls"); } }),
    renderer: new Proxy({}, { get() { throw new Error("No layout changes"); } }),
  } as unknown as Context;
  const stop = setupAvisos(context, async (notice, signal) => {
    assert.equal(signal.aborted, false); active++; maximumActive = Math.max(maximumActive, active);
    await new Promise(resolve => setTimeout(resolve, 2)); active--;
    if (fail) throw new Error("PRIVATE_ERROR");
    notices.push(notice); return { notification: true, sound: notice.sound };
  });
  const emit = (type: string, data: any, id = `${type}-${Math.random()}`) => handlers.get(type)?.forEach(fn => fn({ type, id, data }));
  const settle = () => new Promise(resolve => setTimeout(resolve, 350));
  const menu = () => layers[0].commands[0].run();
  return { settings, memory, stop, emit, settle, notices, toasts, status, permissions, forms, sessions, choices, menu, menus, handlers, setFail: () => { fail = true; }, max: () => maximumActive };
}

test("una sola finalización por ejecución; sin ruido de idle, pasos ni subagentes", async () => {
  const f = fixture();
  try {
    f.emit("session.execution.started", { sessionID: "root" });
    f.emit("session.execution.succeeded", { sessionID: "child" });
    f.emit("session.idle", { sessionID: "root" });
    f.emit("session.step.ended", { sessionID: "root" });
    await f.settle(); assert.equal(f.notices.length, 0);
    f.emit("session.execution.succeeded", { sessionID: "root" }, "done-1");
    f.emit("session.execution.succeeded", { sessionID: "root" }, "done-2");
    await f.settle(); assert.equal(f.notices.length, 1);
    f.emit("session.execution.started", { sessionID: "root" });
    f.emit("session.execution.succeeded", { sessionID: "root" });
    await f.settle(); assert.equal(f.notices.length, 2);
  } finally { f.stop(); }
});

test("permisos y preguntas de hijos se atribuyen al proyecto sin exponer contenido y sin duplicados", async () => {
  const f = fixture();
  try {
    const data = { id: "request", sessionID: "child", message: "SECRET", resources: ["SECRET"] };
    f.emit("permission.asked", data); f.emit("permission.asked", data);
    f.emit("form.created", { form: { id: "form", sessionID: "child", title: "SECRET", fields: ["SECRET"] } });
    f.emit("form.created", { form: { id: "form", sessionID: "child" } });
    f.emit("permission.asked", { id: "unknown", sessionID: "unknown" });
    await f.settle();
    assert.equal(f.notices.length, 2); assert.equal(f.max(), 1);
    assert.equal(f.notices[0].title, "OpenCode · Proyecto");
    assert.doesNotMatch(JSON.stringify(f.notices), /SECRET|PRIVATE/);
  } finally { f.stop(); }
});

test("interrupciones, fallos, permisos pendientes y subagentes activos no producen respuesta terminada", async () => {
  for (const blocked of ["interrupted", "failed", "permission", "form", "child", "running", "restarted", "deleted"]) {
    const f = fixture();
    try {
      f.emit("session.execution.succeeded", { sessionID: "root" });
      if (["interrupted", "failed"].includes(blocked)) f.emit(`session.execution.${blocked}`, { sessionID: "root" });
      if (blocked === "permission") f.permissions.child = [{}];
      if (blocked === "form") f.forms.root = [{}];
      if (blocked === "child") f.status.child = "running";
      if (blocked === "running") f.status.root = "running";
      if (blocked === "restarted") f.emit("session.execution.started", { sessionID: "root" });
      if (blocked === "deleted") f.emit("session.deleted", { sessionID: "root" });
      await f.settle(); assert.equal(f.notices.length, 0, blocked);
    } finally { f.stop(); }
  }
});

test("/avisos silencia conservando notificaciones y persiste el ajuste; prueba también con avisos pausados", async () => {
  const f = fixture();
  try {
    f.choices.push("sound", "test"); await f.menu();
    assert.equal(f.settings.sound, false);
    assert.equal(f.notices.length, 1); assert.equal(f.notices[0].sound, false);
    assert.match(f.menus[1].options[1].title, /Desactivado/);
    f.settings.enabled = false;
    f.emit("permission.asked", { id: "paused", sessionID: "root" });
    await f.settle(); assert.equal(f.notices.length, 1);
    f.choices.push("test"); await f.menu(); assert.equal(f.notices.length, 2);
    f.stop();
    const reload = fixture(f);
    try {
      assert.equal(reload.settings.sound, false);
      reload.settings.enabled = true;
      reload.emit("permission.asked", { id: "paused", sessionID: "root" });
      await reload.settle(); assert.equal(reload.notices.length, 0);
      reload.emit("permission.asked", { id: "new", sessionID: "root" });
      await reload.settle(); assert.equal(reload.notices[0].sound, false);
    } finally { reload.stop(); }
  } finally { f.stop(); }
});

test("filtros por motivo y limpieza de listeners, temporizadores y cola", async () => {
  const f = fixture();
  f.settings.question = false;
  f.emit("form.created", { form: { id: "form", sessionID: "root" } });
  await f.settle(); assert.equal(f.notices.length, 0);
  f.emit("session.execution.succeeded", { sessionID: "root" });
  f.emit("permission.asked", { id: "pending", sessionID: "root" });
  f.stop(); await f.settle(); assert.equal(f.notices.length, 0);
  assert.ok([...f.handlers.values()].every(handlers => handlers.size === 0));
});

test("fallos del adaptador no interrumpen el chat ni exponen errores o causan avisos repetidos", async () => {
  const f = fixture();
  try {
    f.setFail();
    f.emit("permission.asked", { id: "one", sessionID: "root" });
    f.emit("permission.asked", { id: "two", sessionID: "root" });
    await f.settle();
    assert.equal(f.toasts.length, 1); assert.doesNotMatch(JSON.stringify(f.toasts), /PRIVATE_ERROR/);
  } finally { f.stop(); }
});
