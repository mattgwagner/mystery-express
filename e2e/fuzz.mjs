// Clicks through a whole ride: every car, the caboose chase (caught once), the finale, the album and Who am I?. No console errors.
// Usage: node e2e/fuzz.mjs
import { launch, pageUrl } from "./pw.mjs";

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
let step = "start";
const ok = (cond, msg) => { if (!cond) throw new Error(`[${step}] ${msg}`); };
const screen = () => page.evaluate(() => __mx.screen);
const pump = ms => page.evaluate(ms => __mx.pump(ms), ms);
async function click(id) {
  const el = page.locator("#" + id);
  await el.waitFor({ state: "visible", timeout: 6000 });
  await el.click();
}
async function solveLock(wrongFirst) {
  ok(await screen() === "lock", "the lock opens");
  if (wrongFirst) {
    const a = await page.evaluate(() => __mx.L.qs[0].ans);
    const w = (a + 1) % 4;
    await click("ans" + w);
    ok(await page.evaluate(w => document.getElementById("ans" + w).disabled, w), "a wrong answer gets crossed out");
    ok((await page.textContent("#pipSay")).startsWith("Pip:"), "Pip gives a nudge");
  }
  for (let d = 0; d < 3; d++) {
    const a = await page.evaluate(() => __mx.L.qs[__mx.L.cur].ans);
    await page.keyboard.press(String(a + 1));
  }
  ok(await screen() === "reveal", "three right answers open the door");
  await pump(1700);
  ok(await screen() === "intro", "the surprise is revealed");
}

try {
  await page.goto(pageUrl("?debug&test"));
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith("mystex")) localStorage.removeItem(k); });
  await page.goto(pageUrl("?debug&test&freeze"));
  await page.waitForFunction(() => window.__mx);

  step = "audit";
  const problems = await page.evaluate(() => __mx.audit());
  ok(!problems.length, "question audit: " + problems.join(" | "));

  step = "title";
  await click("soundBtn"); await click("soundBtn");
  await click("whoBtn"); await click("whoClose");
  await click("albumBtnT");
  ok(await screen() === "who", "the album asks who you are first");
  await page.fill("#plName", "Tester");
  await click("plAdd");
  ok(await screen() === "album", "adding a player goes on to the album");
  await click("albumBack");
  await click("playBtn");
  ok(await screen() === "ride", "Ride! opens the train");
  ok(await page.evaluate(() => document.getElementById("carCab").disabled), "the caboose starts locked");

  step = "back out of a lock";
  await click("car0");
  await click("lockBack");
  ok(await screen() === "ride", "back to the train from a lock");

  const order = await page.evaluate(() => __mx.save.ride.order);
  for (let i = 0; i < 6; i++) {
    const id = order[i];
    step = `car ${i + 1} (${id})`;
    await click("car" + i);
    await solveLock(i === 0);
    await click("goBtn");
    const type = await page.evaluate(() => __mx.SC.type);
    if (type === "gift") {
      await pump(1500);
      // A real click on a flying treat.
      const hit = await page.evaluate(() => { const t = __mx.SC.treats.find(t => !t.landed); return t ? __mx.toScreen(t.x, t.y) : null; });
      ok(hit, "treats are flying");
      const before = await page.evaluate(() => __mx.SC.caught);
      await page.mouse.click(hit[0], hit[1]);
      ok(await page.evaluate(() => __mx.SC.caught) === before + 1, "clicking a treat catches it");
      if (i < 3) { await click("pauseBtn"); ok(await screen() === "paused", "pause"); await pump(2000); await click("resumeBtn"); ok(await screen() === "gift", "resume"); }
      for (let k = 0; k < 40 && await screen() === "gift"; k++) await pump(500);
    } else if (type === "gag") {
      for (let k = 0; k < 60 && await page.evaluate(() => __mx.SC.phase) !== "pick"; k++) await pump(200);
      const keySlot = await page.evaluate(() => __mx.SC.hats.find(h => h.key).slot);
      await click("hat" + ((keySlot + 1) % 3));
      await pump(3000);
      ok(await page.evaluate(() => __mx.SC.misses) === 1, "a wrong hat is a miss and a new round");
      for (let k = 0; k < 60 && await page.evaluate(() => __mx.SC.phase) !== "pick"; k++) await pump(200);
      const ks = await page.evaluate(() => __mx.SC.hats.find(h => h.key).slot);
      await click("hat" + ks);
      await pump(2600);
    } else if (type === "sneak") {
      const x0 = await page.evaluate(() => { __mx.SC.st = "calm"; __mx.SC.stT = 5; return __mx.SC.x; });
      const b = await page.locator("#sneakBtn").boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down(); await pump(1000); await page.mouse.up();
      const x1 = await page.evaluate(() => __mx.SC.x);
      ok(x1 > x0 + 100, `holding Sneak walks (${x0} -> ${x1})`);
      await pump(500);
      ok(await page.evaluate(() => __mx.SC.x) === x1, "letting go stops");
      await page.evaluate(() => {
        const S = __mx.SC; let t = 0;
        while (__mx.screen === "sneak" && t < 200) { __mx.held.sneak = !(S.st !== "calm"); __mx.pump(1000 / 60); t += 1 / 60; }
        __mx.held.sneak = false;
      });
    }
    ok(await screen() === "done", `${id} ends with the key`);
    await click("doneBtn");
    ok(await page.evaluate(i => __mx.save.ride.done[i], i), "the car stays opened");
  }

  step = "caboose";
  ok(!(await page.evaluate(() => document.getElementById("carCab").disabled)), "six keys open the caboose");
  ok(await page.evaluate(() => __mx.save.tickets) > 0, "tickets were earned");
  await click("carCab");
  await solveLock(false);
  await click("goBtn");
  ok(await screen() === "chase", "the chase starts");
  await page.locator("#jumpBtn").click();
  await pump(150);
  ok(await page.evaluate(() => __mx.SC.y) > 20, "Jump jumps");
  await pump(1000);
  const db = await page.locator("#duckBtn").boundingBox();
  await page.mouse.move(db.x + db.width / 2, db.y + db.height / 2); await page.mouse.down();
  ok(await page.evaluate(() => __mx.held.duck), "Duck holds");
  await page.mouse.up();
  // Stand still and get caught.
  for (let k = 0; k < 40 && await screen() === "chase"; k++) await pump(500);
  ok(await screen() === "caught", "running into everything gets you caught");
  await click("retryBtn");
  ok(await screen() === "chase", "try again restarts the chase");
  await page.evaluate(() => {
    const S = __mx.SC; let t = 0;
    while (__mx.screen === "chase" && S.phase !== "end" && t < 120) {
      let duck = false;
      for (const o of S.obs) { const a = o.x - S.d + __mx.PX - (__mx.PX + 20); if (o.k !== "bridge" && !o.j && a < 85 && a > -40) { o.j = 1; __mx.jump(); } if (o.k === "bridge" && a < 50 && a > -o.w - 40) duck = true; }
      __mx.held.duck = duck; __mx.pump(1000 / 60); t += 1 / 60;
    }
    __mx.held.duck = false;
  });
  await pump(2200);
  ok(await screen() === "finale", "reaching the engine opens the finale");
  await pump(2500);
  const fin = await page.evaluate(() => ({ rides: __mx.save.rides, ticket: __mx.save.stickers.ticket, done: __mx.save.ride.done.some(Boolean) }));
  ok(fin.rides === 1 && fin.ticket === 1 && !fin.done, "a finished ride pays the golden ticket and resets the train: " + JSON.stringify(fin));
  await click("finAlbum");
  step = "album";
  await page.evaluate(() => { __mx.save.tickets = 40; });
  await click("albumBack");
  await click("albumBtn");
  const st0 = await page.evaluate(() => Object.values(__mx.save.stickers).reduce((a, b) => a + b, 0));
  await click("machineBtn");
  ok(await page.evaluate(() => __mx.save.tickets) === 25, "the machine costs 15 tickets");
  ok(await page.evaluate(() => Object.values(__mx.save.stickers).reduce((a, b) => a + b, 0)) === st0 + 1, "and gives a sticker");
  await click("albumBack");
  ok(await screen() === "ride", "album goes back to the train");
  const newOrder = await page.evaluate(() => __mx.save.ride.order);
  ok(newOrder.length === 6, "the new ride has six cars");

  step = "who";
  await click("homeBtn");
  await click("whoBtn");
  await page.fill("#plName", "Second");
  await click("plAdd");
  ok(await page.evaluate(() => __mx.me.name) === "Second", "a second player");
  ok(await page.evaluate(() => __mx.save.rides) === 0, "with their own save");
  await click("whoBtn");
  const firstId = await page.evaluate(() => __mx.roster.list[0].id);
  await click("pl-" + firstId);
  ok(await page.evaluate(() => __mx.save.rides) === 1, "switching back keeps the first player's rides");
  await click("whoBtn");
  await click("del-" + firstId); await click("delNo-" + firstId);
  await click("del-" + firstId); await click("delYes-" + firstId);
  ok(await page.evaluate(() => __mx.roster.list.length) === 1 && await page.evaluate(() => __mx.me) === null, "deleting the current player");
  ok(await page.evaluate(id => localStorage.getItem("mystex.test.v1." + id), firstId) === null, "their save is gone");

  ok(!errors.length, "console errors:\n" + errors.join("\n"));
  console.log("fuzz: ok");
} catch (e) {
  console.error(e.message);
  if (errors.length) console.error(errors.join("\n"));
  process.exitCode = 1;
} finally {
  await browser.close();
}
