import type { Context, AttentionSoundName } from "@opencode/plugin/tui/context";
import { basename } from "node:path";
import type { Notice, Delivery } from "./delivery.ts";

export interface Settings { enabled: boolean; sound: boolean; done: boolean; permission: boolean; question: boolean }
export const defaults: Settings = { enabled: true, sound: true, done: true, permission: true, question: true };
interface Memory { seen: string[]; terminal: string[] }
type Kind = "done" | "permission" | "question";
const messages: Record<Kind, string> = { done: "Respuesta terminada.", permission: "Hay un permiso pendiente.", question: "Hay una pregunta pendiente." };

export function setupAvisos(context: Context, deliver: (notice: Notice, signal: AbortSignal) => Promise<Delivery>) {
  const [settings, save] = context.storage.store<Settings>("settings.v1", { initial: { ...defaults } });
  const [memory, remember] = context.storage.memory<Memory>("events.v1", { initial: { seen: [], terminal: [] } });
  const abort = new AbortController();
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  let disposed = false, menuOpen = false, failureShown = false;
  let queue = Promise.resolve();
  const view = (): Settings => Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key, typeof settings[key as keyof Settings] === "boolean" ? settings[key as keyof Settings] : fallback])) as unknown as Settings;
  const once = (key: string) => {
    if (memory.seen.includes(key)) return false;
    remember(draft => { draft.seen.push(key); if (draft.seen.length > 512) draft.seen.splice(0, draft.seen.length - 512); });
    return true;
  };
  const root = (id: string) => {
    const session = context.data.session.get(id);
    if (!session) return;
    return context.data.session.get(context.data.session.root(id));
  };
  function title(id?: string) {
    const session = id ? root(id) : undefined;
    const project = session ? context.data.project.get(session.projectID) : undefined;
    const name = project?.name || (project?.canonical ? basename(project.canonical) : "");
    // No titles, commands, paths, forms, model output or permission resources.
    return name ? `OpenCode · ${name.replace(/[\x00-\x1f\x7f-\x9f]/g, "").slice(0, 60)}` : "OpenCode";
  }
  function send(kind: Kind, sessionID?: string, test = false) {
    const task = queue.then(async () => {
      const current = view();
      if (disposed || (!test && (!current.enabled || !current[kind]))) return;
      try {
        const result = await deliver({ title: title(sessionID), message: test ? "Prueba de avisos." : messages[kind], sound: current.sound }, abort.signal);
        if (disposed) return;
        if (test) context.ui.toast.show({ title: "Avisos", variant: result.notification ? "success" : "warning", message: result.notification
          ? `Prueba enviada a Windows${current.sound ? " con sonido" : " sin sonido"}. La presentación depende de los ajustes de Windows.`
          : "Windows no ha aceptado la notificación. Revisa los permisos de notificaciones." });
        else if (!result.notification) showFailure();
      } catch { if (!disposed) showFailure(); }
    });
    queue = task.catch(() => {});
    return task;
  }
  function showFailure() {
    if (failureShown) return;
    failureShown = true;
    context.ui.toast.show({ title: "Avisos", message: "No se pudo enviar el aviso. Revisa las notificaciones de Windows y usa Probar en /avisos.", variant: "warning" });
  }
  const cancelDone = (id: string) => { clearTimeout(pending.get(id)); pending.delete(id); };
  const blocked = (id: string) => context.data.session.family(id).some(child =>
    (context.data.session.permission.list(child)?.length ?? 0) > 0 ||
    (context.data.session.form.list(child)?.length ?? 0) > 0 ||
    (child !== id && context.data.session.get(child)?.parentID === id && context.data.session.status(child) === "running"));
  const stops = [
    context.data.on("session.execution.started", event => {
      const id = event.data.sessionID;
      if (!once(event.id)) return;
      cancelDone(id);
      remember(draft => { draft.terminal = draft.terminal.filter(value => value !== id); });
    }),
    context.data.on("session.execution.succeeded", event => {
      const id = event.data.sessionID, session = context.data.session.get(id);
      if (!session || session.parentID || !once(event.id) || memory.terminal.includes(id)) return;
      remember(draft => { draft.terminal.push(id); if (draft.terminal.length > 512) draft.terminal.shift(); });
      cancelDone(id);
      pending.set(id, setTimeout(() => {
        pending.delete(id);
        if (!disposed && context.data.session.status(id) !== "running" && !blocked(id)) void send("done", id);
      }, 300));
    }),
    context.data.on("session.execution.interrupted", event => cancelDone(event.data.sessionID)),
    context.data.on("session.execution.failed", event => cancelDone(event.data.sessionID)),
    context.data.on("session.deleted", event => cancelDone(event.data.sessionID)),
    context.data.on("permission.asked", event => {
      if (!root(event.data.sessionID) || !once(`permission:${event.data.id}`)) return;
      void send("permission", event.data.sessionID);
    }),
    context.data.on("form.created", event => {
      if (!root(event.data.form.sessionID) || !once(`form:${event.data.form.id}`)) return;
      void send("question", event.data.form.sessionID);
    }),
  ];
  async function open() {
    if (menuOpen || disposed) return;
    menuOpen = true;
    const label = (value: boolean) => value ? "Activado" : "Desactivado";
    let selected = "sound";
    try {
      while (!disposed) {
        const current = view();
        const choice = await context.ui.dialog.select({ title: "Avisos", current: selected, options: [
          { value: "enabled", title: `Avisos: ${label(current.enabled)}` },
          { value: "sound", title: `Sonido: ${label(current.sound)}`, description: "Puedes silenciarlo y conservar las notificaciones de Windows." },
          { value: "done", title: `Respuesta terminada: ${label(current.done)}` },
          { value: "permission", title: `Permisos pendientes: ${label(current.permission)}` },
          { value: "question", title: `Preguntas pendientes: ${label(current.question)}` },
          { value: "test", title: "Probar notificación", description: "Envía una prueba con el ajuste de sonido elegido, aunque los avisos estén pausados." },
        ] });
        if (!choice || disposed) return;
        selected = choice;
        if (choice === "test") { failureShown = false; await send("done", undefined, true); }
        else if (choice in defaults) await save(draft => { draft[choice as keyof Settings] = !current[choice as keyof Settings]; });
      }
    } catch { if (!disposed) context.ui.toast.show({ title: "Avisos", message: "No se pudieron guardar las preferencias de avisos.", variant: "error" }); }
    finally { menuOpen = false; }
  }
  context.keymap.layer(() => ({ mode: "global", commands: [{ id: "personal.avisos.settings", title: "Configurar avisos y probar notificación", group: "Avisos", palette: true, slash: { name: "avisos" }, run: open }] }));
  return () => {
    disposed = true; abort.abort();
    stops.reverse().forEach(stop => stop());
    pending.forEach(clearTimeout); pending.clear();
    if (menuOpen) context.ui.dialog.clear();
  };
}

export function nativeNotice(context: Context) {
  return async (notice: Notice): Promise<Delivery> => context.attention.notify({
    title: notice.title, message: notice.message, notification: { when: "always" },
    sound: notice.sound ? { name: "done" as AttentionSoundName, when: "always" } : false,
  });
}
