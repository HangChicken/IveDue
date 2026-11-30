// Minimal CDP driver: launch Chrome with a temp profile, load an unpacked extension, drive pages.
import { spawn } from "node:child_process";
import fs from "node:fs";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch({ profile, port = 9333, width = 1440, height = 900, dark = false }) {
  fs.rmSync(profile, { recursive: true, force: true });
  const args = [
    `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--enable-unsafe-extension-debugging",
    "--no-first-run", "--no-default-browser-check", "--ignore-certificate-errors",
    "--host-resolver-rules=MAP learn.ivey.ca 127.0.0.1:8443, MAP apps2.ivey.ca 127.0.0.1:8443",
    `--window-size=${width},${height}`, "about:blank"
  ];
  if (dark) args.push("--force-dark-mode");
  const proc = spawn(CHROME, args, { stdio: "ignore" });
  let ver;
  for (let i = 0; i < 50; i += 1) {
    try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  const browser = await connect(ver.webSocketDebuggerUrl);
  return { proc, browser, port, close: () => { try { proc.kill(); } catch {} } };
}

export async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    } else listeners.forEach((fn) => fn(msg));
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
    });
  return { send, on: (fn) => listeners.push(fn), ws };
}

export async function openPage(browser, url) {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => browser.send(m, p, sessionId);
  await s("Page.enable");
  await s("Runtime.enable");
  const page = {
    targetId, sessionId, send: s,
    async goto(u, wait = 2500) { await s("Page.navigate", { url: u }); await sleep(wait); },
    async eval(expr) {
      const r = await s("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async shot(file, clip) {
      const r = await s("Page.captureScreenshot", clip ? { format: "png", clip: { ...clip, scale: 1 } } : { format: "png" });
      fs.writeFileSync(file, Buffer.from(r.data, "base64"));
      return file;
    },
    async frameEval(urlPart, expr) {
      // evaluate inside an iframe (cross-origin OK through CDP)
      const tree = await s("Page.getFrameTree");
      const frames = [];
      (function walk(n) { frames.push(n.frame); (n.childFrames || []).forEach(walk); })(tree.frameTree);
      const f = frames.find((x) => x.url.includes(urlPart));
      if (!f) throw new Error("frame not found: " + urlPart);
      const { executionContextId } = await s("Page.createIsolatedWorld", { frameId: f.id, worldName: "probe" });
      const r = await s("Runtime.evaluate", { expression: expr, contextId: executionContextId, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async setViewport(width, height) {
      await s("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    },
    async dark(on) {
      await s("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: on ? "dark" : "light" }] });
    }
  };
  return page;
}

export { sleep };
