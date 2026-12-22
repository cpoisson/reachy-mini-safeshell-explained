// Headless walk through the page: fails on any console or HTTP error; screenshots go to the folder given.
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
    await p.goto(url); await p.waitForFunction(() => window.demo, null, { timeout: 30000 });
    // at: seconds into the move, after the camera has settled
    const shot = async (tag, at) => {
      await p.evaluate((at) => { for (let i = 0; i < 90; i++) demo.step(0.05); demo.S.t = at; demo.step(0); }, at);
      await p.screenshot({ path: `${out}/${name}-${tag}.png` });
    };
    await shot("1-watch", 0.8);
    await p.click("[data-guess=nothing]"); await shot("2-reveal", 5.61);
    if (!/^[01]\.\d mm$/.test(await p.textContent("#mm"))) errors.push(`${name}: expected a near contact, got ${await p.textContent("#mm")}`);
    await p.click("[data-to=fix]"); await shot("3-fix", 5.61);
    const g = parseFloat(await p.textContent("#mm")); if (!(g > 4)) errors.push(`${name}: SafeShell gap ${g}`);
    await p.click("[data-run=original]"); await p.click("[data-to=use]"); await shot("4-use", 2);
    await p.close();
  }
  await b.close();
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  console.log("page OK");
})();
