// Screenshots of every screen at 1920x1080 and 1366x768 with every button inside the window,
// a reload that keeps progress, and slow players who can still finish every scene and the chase.
// Usage: node e2e/play.mjs
import { launch, pageUrl } from "./pw.mjs";
import { mkdirSync } from "node:fs";
mkdirSync(new URL("../shots/", import.meta.url), { recursive: true });
const shot = (page, name) => page.screenshot({ path: new URL(`../shots/${name}.png`, import.meta.url).pathname });
const browser = await launch();
const errors = [];
let step = "start";
const ok = (cond, msg) => { if (!cond) throw new Error(`[${step}] ${msg}`); };

async function open(vp, q, freeze = true) {
  const page = await browser.newPage({ viewport: vp });
  page.on("pageerror", e => errors.push(`${step}: ${e.message}`));
  page.on("console", m => { if (m.type() === "error") errors.push(`${step}: ${m.text()}`); });
  await page.goto(pageUrl("?debug&test"));
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith("mystex")) localStorage.removeItem(k); });
  await page.goto(pageUrl("?debug&test" + (q ? "=" + q : "") + (freeze ? "&freeze" : "")));
  await page.waitForFunction(() => window.__mx, null, { timeout: 5000 });
  return page;
}
async function fit(page) {
  return page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll("button, input")) {
      if (el.hidden || el.closest("[hidden]")) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push((el.id || el.textContent || "").trim().slice(0, 40));
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("page scrolls sideways");
    return bad;
  });
}
const SHOTS = ["title", "who", "ride", "ride6", "lock", "caboose", "reveal", "intro", "gift", "toys", "gag", "gus", "hush", "moth", "chase", "caught", "done", "finale", "album"];

try {
  for (const [vp, tag] of [[{ width: 1920, height: 1080 }, ""], [{ width: 1366, height: 768 }, "1366-"]]) {
    for (const [i, name] of SHOTS.entries()) {
      step = tag + name;
      const page = await open(vp, name);
      await page.waitForTimeout(120);
      const bad = await fit(page);
      ok(!bad.length, "outside the window: " + bad.join(", "));
      // Cards must not cover the lock door or the action.
      if (name === "lock") {
        const r = await page.evaluate(() => { const b = document.getElementById("sLock").getBoundingClientRect(); return { left: b.left, w: innerWidth }; });
        ok(r.left > r.w * .45, "the question panel leaves the door visible");
      }
      await shot(page, `${String(i + 1).padStart(2, "0")}-${tag}${name}`);
      await page.close();
    }
  }

  // Saves survive a reload, mid-ride.
  step = "reload";
  {
    const page = await open({ width: 1920, height: 1080 }, "ride");
    await page.evaluate(() => { __mx.save.ride.done[2] = true; __mx.save.tickets = 17; localStorage.setItem("mystex.test.v1.tester", JSON.stringify(__mx.save)); });
    await page.goto(pageUrl("?debug&test"));
    await page.waitForFunction(() => window.__mx);
    const s = await page.evaluate(() => ({ me: __mx.me && __mx.me.name, t: __mx.save.tickets, d: __mx.save.ride.done[2] }));
    ok(s.me === "Tester" && s.t === 17 && s.d, "progress kept: " + JSON.stringify(s));
    await page.close();
  }

  // Slow players. Sneak: lets go 0.35 s after the warning starts. Chase: reacts late, retries until through.
  const page = await open({ width: 1920, height: 1080 }, "ride");
  for (const skin of ["hush", "moth"]) {
    step = "slow sneak " + skin;
    const out = await page.evaluate(skin => {
      const mx = __mx; mx.save.ease.sneak = 1; mx.testSetup(skin); // testSetup opens the scene mid-danger; reset it to the start
      const S = mx.SC; S.st = "calm"; S.stT = 2.5; S.x = 150; S.cp = 150; S.caught = 0; S.knock = 0; S.look = 0;
      let warnFor = 0, t = 0;
      while (mx.screen === "sneak" && t < 240) {
        const danger = S.st === "warn" || S.st === "look" || S.st === "dive";
        warnFor = danger ? warnFor + 1 / 60 : 0;
        mx.held.sneak = !(danger && warnFor > .35);
        mx.pump(1000 / 60); t += 1 / 60;
      }
      mx.held.sneak = false;
      return { screen: mx.screen, caught: S.caught, t: Math.round(t) };
    }, skin);
    ok(out.screen === "done", `a slow sneaker gets through ${skin}: ` + JSON.stringify(out));
    ok(out.caught <= 1, `a player who lets go 0.35 s late is rarely caught in ${skin}: ` + JSON.stringify(out));
    console.log(`  ${skin}: ${out.t}s, caught ${out.caught}`);
  }

  step = "slow chase";
  for (const late of [0, .12, .2]) {
    const res = await page.evaluate(late => {
      const mx = __mx; mx.save.ease.chase = 1;
      let tries = 0, hitsTotal = 0;
      while (tries < 8) {
        tries++;
        mx.testSetup("chase");
        const S = mx.SC; let t = 0, pending = [];
        while (mx.screen === "chase" && S.phase === "run" && t < 120) {
          const v = S.v;
          // Ideal: jump when a vent/gap front is ~85 px ahead; duck from 50 px before a bridge until it passes.
          let wantDuck = false;
          for (const o of S.obs) {
            const ahead = o.x - S.d + mx.PX - (mx.PX + 20);
            if (o.k !== "bridge" && !o.jumped && ahead < 85 && ahead > -40) { o.jumped = true; pending.push(t + late); }
            if (o.k === "bridge" && ahead < 50 - late * v && ahead > -o.w - 40) wantDuck = true;
          }
          if (pending.length && pending[0] <= t) { pending.shift(); mx.jump(); }
          mx.held.duck = wantDuck;
          mx.pump(1000 / 60); t += 1 / 60;
        }
        hitsTotal += S.hits;
        mx.held.duck = false;
        if (S.phase === "end") { mx.pump(2500); break; }
      }
      return { tries, screen: mx.screen, hits: hitsTotal, ease: mx.save.ease.chase };
    }, late);
    console.log(`  chase late ${late}s: ${JSON.stringify(res)}`);
    ok(res.screen === "finale", `a player ${late}s late finishes the chase within 8 tries: ` + JSON.stringify(res));
  }
  await page.close();

  ok(!errors.length, "console errors:\n" + errors.join("\n"));
  console.log("play: ok");
} catch (e) {
  console.error(e.message);
  if (errors.length) console.error(errors.join("\n"));
  process.exitCode = 1;
} finally {
  await browser.close();
}
