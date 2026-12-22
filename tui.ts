import { Plugin } from "@opencode/plugin/tui";
import { setupAvisos, nativeNotice } from "./controller.ts";
import { windowsNotice } from "./delivery.ts";

export default Plugin.define({ id: "personal.avisos", setup(context) {
  return setupAvisos(context, process.platform === "win32" ? windowsNotice : nativeNotice(context));
} });
