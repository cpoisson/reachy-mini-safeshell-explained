// Headless walk through every screen and tab: fails on any console or HTTP error, overflow or wrong reading.
//   NODE_PATH=<dir with playwright-core>/node_modules node tools/check_page.cjs http://localhost:8123/ /tmp/shots
const { chromium } = require("playwright-core");
(async () => {
  const [url, out] = process.argv.slice(2), errors = [];
  const b = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  for (const [name, width, height] of [["desktop", 1280, 800], ["phone", 390, 844]]) {
    const p = await b.newPage({ viewport: { width, height } });
    p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
    await p.goto(url); await p.waitForFunction(() => window.demo, null, { timeout: 60000 });
    const red = () => p.evaluate(() => document.querySelector("#mm").style.color === "rgb(255, 90, 77)");
    // Settle the camera, then stop at the closest moment of what is playing.
    const shot = async (tag) => {
      await p.evaluate(() => {
        for (let i = 0; i < 90; i++) demo.step(0.05, false);
        const F = demo.playing().main; demo.S.t = F.reduce((m, f, j) => (f.gap < F[m].gap ? j : m), 0) / 50; demo.step(0);
      });
      await p.screenshot({ path: `${out}/${name}-${tag}.png` });
      const over = await p.evaluate(() => { const m = document.querySelector("main"); return [m.scrollHeight - m.clientHeight, m.scrollWidth - m.clientWidth]; });
      const wide = await p.evaluate(() => { const m = document.querySelector("main").getBoundingClientRect(); return [...document.querySelectorAll("main button")].filter((b) => b.offsetWidth && b.getBoundingClientRect().right > m.right - 10).map((b) => b.textContent); });
      if (wide.length) errors.push(`${name} ${tag}: outside the card: ${wide}`);
      if (over[0] > 2 || over[1] > 2) errors.push(`${name} ${tag}: card overflows by ${over}`);
    };
    const n = await p.evaluate(() => demo.SCREENS.map((s) => (s.tabs ? s.tabs.map((t) => t.label) : [""])));
    for (let i = 0; i < n.length; i++) {
      for (let t = 0; t < n[i].length; t++) {
        if (n[i][t]) await p.click(`#tabs button:nth-child(${t + 1})`);
        const tag = `${String(i).padStart(2, "0")}${n[i][t] && "-" + n[i][t]}`;
        if (i === 0) {
          if (t === 0) await p.screenshot({ path: `${out}/${name}-start.png` });
          await p.click("[data-inside='1']"); await shot(`${tag}-without`); if (!(await red())) errors.push(`${name} ${tag}: no hit`);
          await p.click("[data-on='1']"); await shot(`${tag}-with`); if (await red()) errors.push(`${name} ${tag}: SafeShell hits`);
        } else if (i === 1) {
          for (const l of [0, 1, 4]) { await p.fill("#level", String(l)); await shot(`${tag}-${l}`); }
        } else await shot(tag);
      }
      if (i < n.length - 1) await p.click("#next");
    }
    await p.close();
  }
  await b.close();
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  console.log("page OK");
})();
