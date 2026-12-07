# Mystery Express

A night train where every car is locked and every car is a surprise. Crack the three-dial lock, find out what's behind the door, and collect the key. Six keys open the caboose, where the one chase in the game happens, and then the ride ends with the super surprise.

Brief: mattgwagner/mystery-express#1.

## Run it

- `bun server.ts` (or `npm start`) serves it on http://127.0.0.1:4863
- `npm run check` runs both gates. If Chromium closes itself on launch, run `TMPDIR=$HOME/.cache/pw-tmp npm run check`.
- Deploy: `npx -y wrangler@4 deploy`, then compare `sha256sum public/index.html` with `curl -s https://mystery-express.mattgwagner.workers.dev | sha256sum`.

## How it's built

Everything is in `public/index.html`: Canvas 2D drawn in a 1600×900 space scaled to the window, HTML buttons on top, and Web Audio sound effects. No image or audio files, and the page makes no requests.

- **The ride.** Six cars plus the caboose. Which scene is behind which car (`save.ride.order`) is shuffled on every ride. The cars are buttons laid over the drawing.
- **Locks.** Three dials, each one a four-choice question (number keys 1–4 also work). The questions mix times tables, division facts, counting coins, elapsed time, adding and subtracting, and read-the-clue riddles (`GEN`, `RIDDLES`). A wrong pick gets crossed out and Pip gives a nudge, so he can't get stuck. The level (`save.lv`, 0–2) goes up after two clean locks and down after a lock with 3+ misses. The caboose lock uses two-step word problems. Nothing on screen names a subject.
- **Scenes.** Two of each type:
  - Gift (Toy Car, Candy Car): click flying treats for 12 seconds. Gold ones are worth 5.
  - Gag (Noodle's hats, Gus's buckets): a shell game. Each miss means fewer, slower shuffles, and after two misses the right hat wiggles.
  - Sneak (Hush, Mothball): hold Sneak, and let go when Hush turns around or when Mothball's wings glow. Getting caught sends you back to the last flag.
- **The Brakeman chase.** A roof runner to the engine. Jump the vents and gaps, duck the bridges. Every hit lets him close in, and he catches you if he gets close enough.
- **Hidden ease.** Each catch makes the next try a little kinder: in sneak cars, a longer warning (+15%, capped at 1.9×), and in the chase, a slower train (+12%, capped at 1.6×, with some taken back after a clear). Nothing on screen says so.
- **Finale.** A party in the caboose with the whole cast. The first ride pays the Golden Ticket sticker.
- **Stickers.** 24 to find (common, shiny, golden), from gift and gag cars, the finale and the sticker machine (15 tickets).
- **Who am I?** Each player has their own save in `localStorage` (`mystex.players`, `mystex.v1.<id>`), and every read and write is in try/catch. `?test` uses `mystex.test.*`.
- **Hooks.** `?debug` or `?test` exposes `window.__mx`. `?test=<screen>` opens a screen directly (title, who, ride, ride6, lock, caboose, reveal, intro, gift, toys, gag, gus, hush, moth, chase, caught, done, finale, album). `&freeze` stops the frame loop so tests can step time with `__mx.pump(ms)`.

## Tests

- `e2e/fuzz.mjs`: checks 2,800 generated questions (four distinct options, the answer present), then clicks through a whole ride. That covers a wrong answer, every car, a real treat click, a wrong hat, holding Sneak, Jump and Duck, getting caught and retrying, the finale, the sticker machine, and adding, switching and deleting players. It fails on any console error.
- `e2e/play.mjs`: screenshots every screen at 1920×1080 and 1366×768 and checks every button is inside the window. It also checks that a reload keeps progress, that a sneaker who lets go 0.35 s late gets through both sneak cars, and that a runner up to 0.2 s late finishes the chase within 8 tries. Screenshots land in `shots/`.
