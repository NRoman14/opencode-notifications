import { spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export interface Notice { title: string; message: string; sound: boolean }
export interface Delivery { notification: boolean; sound: boolean; reason?: string }

/** Text goes through JSON stdin, never through shell interpolation or command arguments. */
export function windowsNotice(notice: Notice, signal?: AbortSignal): Promise<Delivery> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new Error("disposed")); return; }
    const executable = join(process.env.SystemRoot ?? "C:\\Windows", "System32/WindowsPowerShell/v1.0/powershell.exe");
    const child = spawn(executable, ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", fileURLToPath(new URL("./windows.ps1", import.meta.url))], {
      windowsHide: true, stdio: ["pipe", "pipe", "pipe"], signal,
    });
    let output = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("notification_timeout")); }, 15000);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      output += chunk;
      if (output.length > 4096) { child.kill(); reject(new Error("notification_output_limit")); }
    });
    child.stderr.resume();
    child.once("error", () => { clearTimeout(timer); reject(new Error("notification_failed")); });
    child.once("close", code => {
      clearTimeout(timer);
      if (code !== 0) { reject(new Error("notification_failed")); return; }
      try {
        const result = JSON.parse(output.replace(/^\uFEFF/, ""));
        resolve({ notification: result.notification === true, sound: result.sound === true, reason: result.reason });
      } catch { reject(new Error("notification_invalid_result")); }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(notice), "utf8");
  });
}
