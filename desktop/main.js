// LockIn Study desktop app (Windows, Mac, Linux).
// - The whole app runs from files on this computer (app://lockin/), not from a website tab.
// - LockIn's AI runs on this computer too (localai.js, the "This computer" setting is on by default here):
//   free for the student, free for LockIn Study LLC, private, and it works offline after one download.
// - Accounts, codes and syncing still talk to lockinstudy.vercel.app when there's internet.
// - The app keeps itself up to date: every file it shows is quietly refreshed from the site for next time.
const { app, BrowserWindow, protocol, net, shell, session, Menu, ipcMain } = require("electron");
const path = require("path"), fs = require("fs"), fsp = fs.promises;

const SITE = "https://lockinstudy.vercel.app";
const SCHEME = "app", HOST = "lockin";
const START = `${SCHEME}://${HOST}/`;

// Multi-threaded AI needs SharedArrayBuffer (cross-origin isolation).
app.commandLine.appendSwitch("enable-features", "SharedArrayBuffer");
app.commandLine.appendSwitch("enable-unsafe-webgpu"); // lets the AI use the graphics card on more computers

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();

const bundled = () => path.join(process.resourcesPath || __dirname, "web");
const devBundled = path.join(__dirname, "web");
const cacheDir = () => path.join(app.getPath("userData"), "web");

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon",
  ".wasm": "application/wasm", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json", ".lockin": "application/json" };
const ISO = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "credentialless", "Cache-Control": "no-cache" };

function safe(p) { const n = path.posix.normalize(p).replace(/^(\.\.(\/|$))+/, ""); return n.startsWith("/") ? n.slice(1) : n; }
async function exists(f) { try { const s = await fsp.stat(f); return s.isFile(); } catch (e) { return false; } }
function reply(buf, rel, status = 200) {
  const ext = path.extname(rel).toLowerCase();
  return new Response(buf, { status, headers: { "Content-Type": TYPES[ext] || "application/octet-stream", ...ISO } });
}

// Refresh a file from the site in the background (once per run), so the next launch has the newest version.
const refreshed = new Set();
async function refresh(rel, force) {
  if (refreshed.has(rel) && !force) return null; refreshed.add(rel);
  try {
    const r = await net.fetch(SITE + "/" + rel.split("/").map(encodeURIComponent).join("/"), { cache: "no-store" });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    const out = path.join(cacheDir(), rel);
    await fsp.mkdir(path.dirname(out), { recursive: true });
    await fsp.writeFile(out + ".tmp", buf); await fsp.rename(out + ".tmp", out);
    return buf;
  } catch (e) { return null; }
}

async function serve(req) {
  const u = new URL(req.url);
  let p = decodeURIComponent(u.pathname);
  // Server things (accounts, codes, AI online, syncing) go to the LockIn Study server
  if (p.startsWith("/api/") || p === "/config.js") {
    try {
      const body = ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.from(await req.arrayBuffer());
      const headers = new Headers(req.headers); headers.delete("origin"); headers.delete("host");
      const init = { method: req.method, headers, body };
      const r = await net.fetch(SITE + p + u.search, init);
      const h = new Headers(r.headers); for (const k in ISO) h.set(k, ISO[k]);
      return new Response(r.body, { status: r.status, headers: h });
    } catch (e) {
      return new Response(JSON.stringify({ code: "offline", message: "No internet right now. Studying still works offline." }), { status: 503, headers: { "Content-Type": "application/json", ...ISO } });
    }
  }
  if (p === "/sw.js") return new Response("", { status: 404 }); // the installed app keeps its own files, no service worker
  if (p === "/" || p === "") p = "/index.html";
  let rel = safe(p);
  if (!path.extname(rel)) rel += ".html";          // /okay -> okay.html, /buy -> buy.html (like the website)
  for (const base of [cacheDir(), bundled(), devBundled]) {
    const f = path.join(base, rel);
    if (await exists(f)) {
      const big = /\.(wasm|png|jpg|jpeg|webp|mp3|wav|ogg|woff2)$/i.test(rel);
      if (!big || base !== cacheDir()) refresh(rel);   // keep it fresh for next time
      return reply(await fsp.readFile(f), rel);
    }
  }
  const got = await refresh(rel, true);              // not on this computer yet: get it once, keep it
  if (got) return reply(got, rel);
  return new Response("Not found", { status: 404, headers: ISO });
}

function external(url) {
  try { const u = new URL(url); if (["https:", "http:", "mailto:", "sms:", "tel:"].includes(u.protocol)) shell.openExternal(url); } catch (e) {}
}

// Remembers whether you left LockIn in full screen, so it opens the same way next time.
const PREFS = () => path.join(app.getPath("userData"), "window.json");
function readPrefs() { try { return JSON.parse(require("fs").readFileSync(PREFS(), "utf8")) || {}; } catch (e) { return {}; } }
function savePrefs(p) { try { require("fs").writeFileSync(PREFS(), JSON.stringify(p)); } catch (e) {} }

function createWindow() {
  const prefs = readPrefs();
  const win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 380, minHeight: 600, backgroundColor: "#0f1220", show: false, title: "LockIn Study",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, spellcheck: true, backgroundThrottling: false }
  });
  // Opens filling the screen like any app: maximized, or full screen if that is how you left it.
  win.once("ready-to-show", () => { if (prefs.fullscreen) win.setFullScreen(true); else win.maximize(); win.show(); });
  const tell = () => { const f = win.isFullScreen(); savePrefs({ fullscreen: f }); try { win.webContents.send("lk-fs", f); } catch (e) {} };
  win.on("enter-full-screen", tell); win.on("leave-full-screen", tell);
  // F11 toggles full screen (there is no menu bar to do it from)
  win.webContents.on("before-input-event", (e, input) => { if (input.type === "keyDown" && input.key === "F11") { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); } });
  // Links to other sites (checkout, ChatGPT, email, texting Max) open in the normal browser / phone apps
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith(START)) return { action: "allow" }; external(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => {
    if (url.startsWith(START)) return;
    if (url.startsWith(SITE)) { e.preventDefault(); const u = new URL(url); win.loadURL(START + u.pathname.replace(/^\//, "") + u.search + u.hash); return; }
    e.preventDefault(); external(url);
  });
  win.loadURL(START);
  return win;
}

ipcMain.on("lk-fs-toggle", (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.setFullScreen(!w.isFullScreen()); });
ipcMain.handle("lk-fs-get", (e) => { const w = BrowserWindow.fromWebContents(e.sender); return !!(w && w.isFullScreen()); });

app.whenReady().then(() => {
  protocol.handle(SCHEME, serve);
  // Okay Study needs the mic; nothing else is allowed
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(["media", "microphone", "audioCapture", "clipboard-sanitized-write", "notifications", "fullscreen"].includes(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => ["media", "microphone", "audioCapture", "clipboard-sanitized-write", "notifications", "fullscreen"].includes(perm));
  if (process.platform !== "darwin") Menu.setApplicationMenu(null);
  createWindow();
  app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
