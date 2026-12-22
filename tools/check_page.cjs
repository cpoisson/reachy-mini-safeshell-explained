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
      await p.evaluate((at) => { for (let i = 0; i < 90; i++) demo.step(0.05, false); demo.S.t = at; demo.step(0); }, at);
      await p.screenshot({ path: `${out}/${name}-${tag}.png` });
    };
    const rounds = await p.evaluate(() => demo.ROUNDS.map((r, i) => {
      const f = demo.motions[i].runs.original, k = f.reduce((m, x, j) => (x.gap < f[m].gap ? j : m), 0);
      return { id: r.id, answer: r.answer, hit: r.hit, at: k / demo.motions[i].rate };
    }));
    for (const r of rounds) {
      const red = () => p.evaluate(() => document.querySelector("#mm").style.color === "rgb(255, 90, 77)");
      await shot(`${r.id}-1`, r.at); await p.click(`[data-guess=${r.answer}]`); await shot(`${r.id}-2`, r.at);
      if ((await red()) !== (r.hit !== null)) errors.push(`${name} ${r.id}: hit colour is wrong`);
      await p.click("#reveal-next");
      if (r.hit === null) continue;
      await shot(`${r.id}-3`, r.at); if (await red()) errors.push(`${name} ${r.id}: SafeShell shows a hit`);
      await p.click("[data-run=original]"); await p.click("#fix-next");
    }
    if ((await p.textContent("#score")) !== "You spotted 5 of 5") errors.push(`${name}: ${await p.textContent("#score")}`);
    await p.click("[data-to=learn]");
    for (const [id, at] of [["measure", 0.55], ["predict", 0.5], ["room", 0], ["steer", 0.5]]) {
      if (id === "room") await p.fill("#speed", "150");
      await shot(`how-${id}`, at);
      if (id === "room" && (await p.textContent("#mm")) !== "5.6 mm") errors.push(`${name}: room ${await p.textContent("#mm")}`);
      await p.click("#learn-next");
    }
    for (const w of ["check", "protect", "guard"]) await p.click(`[data-way=${w}]`);
    await shot("end", 1);
    await p.click("[data-for=use] [data-to=again]"); if (!(await p.textContent("#move")).startsWith("1/5")) errors.push("replay");
    await p.close();
  }
  await b.close();
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  console.log("page OK");
})();
