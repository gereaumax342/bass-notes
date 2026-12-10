// Downloads the LockIn web app (the same files lockinstudy.vercel.app serves) into ./web
// so the installed app has everything it needs on day one, even with no internet.
// The app keeps these files fresh by itself after that (see main.js).
const fs = require("fs"), path = require("path");
const SITE = "https://lockinstudy.vercel.app";
(async () => {
  const list = await (await fetch(SITE + "/app-files.json", { cache: "no-store" })).json();
  let ok = 0, bad = 0;
  for (const f of list.files) {
    const out = path.join(__dirname, "web", f);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    try {
      const r = await fetch(SITE + "/" + f.split("/").map(encodeURIComponent).join("/"), { cache: "no-store" });
      if (!r.ok) throw new Error(r.status);
      fs.writeFileSync(out, Buffer.from(await r.arrayBuffer())); ok++;
    } catch (e) { bad++; console.warn("skip", f, e.message); }
  }
  console.log(`web bundle: ${ok} files, ${bad} skipped`);
  if (!fs.existsSync(path.join(__dirname, "web", "index.html"))) { console.error("index.html missing"); process.exit(1); }
})();
