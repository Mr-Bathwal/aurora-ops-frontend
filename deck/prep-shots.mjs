// =====================================================================================
// FILE: deck/prep-shots.mjs  -  DECK ASSET SCRIPT: take element-level screenshots of the running
// app (console, chat rail, robot, prompts, workflow chart, graph, a real agent run, activity, fleet
// grid) into deck/img/*.png for the PowerPoint
// =====================================================================================
// USAGE: node deck/prep-shots.mjs [baseUrl]   (the app + backend must be running; the 'run' assets
// need a working LLM key because they really run the agent)
// KEYWORDS: each asset names a DOM element via a `find` function that runs INSIDE the page and
// returns its rectangle; clip = rectangle + padding; fullPage screenshot with the clip converted to
// page coordinates (a viewport-only clip would cut off off-screen parts); deviceScaleFactor 2 for
// sharp slides; waitForFunction to wait for the agent's verdict; prints the aspect ratios that
// build-deck.mjs needs.
// CROSS-Q: WHY locate elements in the DOM instead of fixed pixel crops?  A: hand-measured offsets
// were all slightly wrong and break whenever the layout moves; this follows the layout and fails
// loudly if an element is missing. NOTE: developer tooling, not part of the web app.
/** Captures deck assets by asking the page where things are, rather than guessing coordinates.
 *
 * The first version cropped by hand-measured pixel offsets, and every one of them was slightly
 * wrong — half a robot in one, prompts shoved into a corner in another. Coordinates eyeballed
 * off a screenshot cannot be right, because the thing being measured moves whenever the layout
 * changes.
 *
 * So each asset here names a DOM element instead. The browser reports its real rectangle and
 * Playwright captures exactly that, with a little padding. If the layout changes, the crop
 * follows it. If an element cannot be found, this fails loudly rather than silently writing a
 * picture of the wrong thing.
 */
// fs/path/url helpers and playwright-core.
import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

// HERE = this folder; IMG = output folder deck/img; BASE = app URL (CLI arg or localhost:3000);
// create the folder.
const HERE = dirname(fileURLToPath(import.meta.url));
const IMG = resolve(HERE, "img");
const BASE = process.argv[2] ?? "http://localhost:3000";
mkdirSync(IMG, { recursive: true });

// Find an installed Chrome/Edge (Windows paths).
const CHROME = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((p) => existsSync(p));

// Headless Chrome with software WebGL.
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--hide-scrollbars"],
});
// 2x, because these land on a slide up to 12 inches wide and anything captured at 1x is soft.
// 2x pixel density, 1440x900 viewport.
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const LOAD = { waitUntil: "domcontentloaded", timeout: 90_000 };

/** Each asset names a page and a locator function that runs *in* the browser and returns the
 *  rectangle to capture. Padding is added around it so nothing is cut flush to its own border. */
// ASSETS: the list of captures. name = file name; url = page to open; pad = extra pixels around the
// element; find() = browser-side function returning the rectangle; optional scrollTo (text of a
// heading to scroll to), runAgent (click Run and wait for a result) and viewport.
const ASSETS = [
  {
    // console: both cards (chat rail + robot with command boxes), found by walking up from the
    // mascot image to its grid.
    name: "console", url: "/run?tab=health", pad: 10,
    // Both cards of the console: the chat rail and the robot with its command boxes.
    find: () => {
      const img = document.querySelector('img[src*="mascot.webp"]');
      const grid = img.closest("div.grid");
      return grid.getBoundingClientRect();
    },
  },
  {
    // rail: just the chat panel - starts at the Command input and walks up to the first bordered
    // ancestor that is tall enough.
    name: "rail", url: "/run?tab=health", pad: 8,
    // Just the chat rail — the panel you actually type into.
    find: () => {
      const input = document.querySelector('input[aria-label="Command"]');
      let el = input;
      while (el && getComputedStyle(el).borderTopWidth === "0px") el = el.parentElement;
      while (el && el.getBoundingClientRect().height < 300) el = el.parentElement;
      return el.getBoundingClientRect();
    },
  },
  {
    // robot: the open card containing the robot, threads and command boxes (first ancestor wider
    // than 700px).
    name: "robot", url: "/run?tab=health", pad: 0,
    // The open card: robot, threads, and the command boxes beside it.
    find: () => {
      const img = document.querySelector('img[src*="mascot.webp"]');
      let el = img;
      while (el && el.getBoundingClientRect().width < 700) el = el.parentElement;
      return el.getBoundingClientRect();
    },
  },
  {
    // prompts: the three example-symptom buttons on the orchestrator tab, as one bounding box.
    name: "prompts", url: "/run?tab=orchestrator", pad: 46,
    // The example symptoms, and nothing else. They are the point of that tab.
    find: () => {
      const btns = [...document.querySelectorAll("button")].filter((b) =>
        /server doing right now|went wrong last night|running out of space/.test(b.textContent)
      );
      const r = btns.map((b) => b.getBoundingClientRect());
      return {
        x: Math.min(...r.map((b) => b.left)), y: Math.min(...r.map((b) => b.top)),
        width: Math.max(...r.map((b) => b.right)) - Math.min(...r.map((b) => b.left)),
        height: Math.max(...r.map((b) => b.bottom)) - Math.min(...r.map((b) => b.top)),
      };
    },
  },
  {
    // chart: the 'Workflow' panel on /auto-remediate (scrolled into view first).
    name: "chart", url: "/auto-remediate", pad: 0, scrollTo: "Workflow",
    // The four stages, already written in plain English — the best asset for a lay audience.
    find: () => {
      const h = [...document.querySelectorAll("h2, h3")].find((e) => e.textContent.trim() === "Workflow");
      let el = h;
      while (el && getComputedStyle(el).borderTopWidth === "0px") el = el.parentElement;
      return el.getBoundingClientRect();
    },
  },
  {
    // graph: the largest SVG on the page (the chain graph).
    name: "graph", url: "/auto-remediate", pad: 0, scrollTo: "Watch the current move through it.",
    // The chain the backend actually walks.
    find: () => {
      const svg = [...document.querySelectorAll("svg")].sort(
        (a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height
               - a.getBoundingClientRect().width * a.getBoundingClientRect().height
      )[0];
      return svg.getBoundingClientRect();
    },
  },
  // run: really runs the health agent and photographs the reasoning trace + report panels (needs
  // the LLM backend).
  {
    // The one asset worth driving the app for. A trace is the product's whole trust argument,
    // and a screenshot of an empty console cannot make it — so this actually runs the agent
    // and photographs what came back.
    //
    // The trace panel renders ~958px tall, past the fold, so these use a taller page and cap
    // the height: the first few tool calls make the point, and a full-length column would be
    // unreadable at slide scale anyway.
    name: "run", url: "/run?tab=health", pad: 0, runAgent: true, viewport: { width: 1440, height: 1500 },
    find: () => {
      const panels = [...document.querySelectorAll(".panel-deep")];
      const t = panels.find((e) => e.innerText.startsWith("Reasoning trace"));
      const r = panels.find((e) => e.innerText.startsWith("Health report"));
      const a = t.getBoundingClientRect(), b = r.getBoundingClientRect();
      return { x: a.x, y: a.y, width: b.right - a.left, height: Math.min(b.height, 470) };
    },
  },
  {
    // trace: only the 'Reasoning trace' panel, capped at 560px tall.
    name: "trace", url: "/run?tab=health", pad: 0, runAgent: true, viewport: { width: 1440, height: 1500 },
    // The tools it chose, in the order it chose them.
    find: () => {
      const t = [...document.querySelectorAll(".panel-deep")].find((e) => e.innerText.startsWith("Reasoning trace"));
      const r = t.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 560) };
    },
  },
  {
    // report: only the 'Health report' panel.
    name: "report", url: "/run?tab=health", pad: 0, runAgent: true, viewport: { width: 1440, height: 1500 },
    // The verdict: one word, colour-coded, with the reasoning beneath it.
    find: () => {
      const r = [...document.querySelectorAll(".panel-deep")].find((e) => e.innerText.startsWith("Health report"));
      return r.getBoundingClientRect();
    },
  },
  {
    // activity: the 'Operational rhythms' section, capped at 330px.
    name: "activity", url: "/activity", pad: 10,
    // The record: what ran, when, and how it resolved.
    find: () => {
      const seed = [...document.querySelectorAll("*")].find((e) => /Operational rhythms/.test(e.textContent) && e.children.length);
      let el = seed;
      while (el && el.getBoundingClientRect().width < 1100) el = el.parentElement;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 330) };
    },
  },
  {
    // fleetgrid: the first row of agent cards, found by walking up until the ancestor contains all
    // three agent names.
    name: "fleetgrid", url: "/agents", pad: 10,
    // The top row of agent tiles. Walk up from one card until the ancestor holds all three
    // live agents — that ancestor is the grid, whatever classes it happens to carry.
    find: () => {
      const names = ["System Health", "Log Analyzer", "Backup & DR"];
      const seed = [...document.querySelectorAll("h3, h2, div")].find(
        (e) => e.textContent.trim() === names[0]
      );
      let el = seed;
      while (el && !names.every((n) => el.textContent.includes(n))) el = el.parentElement;
      const r = el.getBoundingClientRect();
      // Only the first row: the grid is two rows deep and the second is standby agents.
      return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 352) };
    },
  },
];

// measured: aspect ratio (width/height) of each capture.
const measured = {};
// For each asset...
for (const a of ASSETS) {
  // Set the viewport (taller for the run captures) and load the page; wait for fonts and
  // animations.
  await page.setViewportSize(a.viewport ?? { width: 1440, height: 900 });
  await page.goto(BASE + a.url, LOAD);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2600);

  // runAgent: click 'Run' and wait up to 2 minutes until a HEALTHY / WARNING / CRITICAL verdict
  // appears in the text.
  if (a.runAgent) {
    // Drive a real run. Groq answers a seven-tool health check in a few seconds, so the wait
    // is generous rather than optimistic — a half-rendered trace is worse than no screenshot.
    await page.getByRole("button", { name: /^Run$/ }).click({ force: true });
    await page.waitForFunction(() => /HEALTHY|WARNING|CRITICAL/.test(document.body.innerText), null, { timeout: 120_000 });
    await page.waitForTimeout(3200);
  }

  // scrollTo: scroll the heading containing that text to the middle of the screen.
  if (a.scrollTo) {
    await page.evaluate((needle) => {
      const el = [...document.querySelectorAll("h2, h3")].find((e) => e.textContent.includes(needle));
      if (el) el.scrollIntoView({ block: "center", behavior: "instant" });
    }, a.scrollTo);
    await page.waitForTimeout(1400);
  }

  // Run find() in the page to get the rectangle; fail loudly if it is missing or tiny.
  const box = await page.evaluate(a.find);
  if (!box || box.width < 40 || box.height < 40) throw new Error(`${a.name}: could not locate its element`);

  /* Full-page capture, and the clip converted into page coordinates.
     A viewport-clipped screenshot silently returns only the part of an element that happens to
     be on screen — which is how the chain graph came out with its lower half cut away. */
  // Convert viewport coordinates to page coordinates by adding the scroll offset.
  const scrollY = await page.evaluate(() => window.scrollY);
  // Clip rectangle = element box +- padding.
  const clip = {
    x: Math.max(0, Math.round(box.x - a.pad)),
    y: Math.max(0, Math.round(box.y + scrollY - a.pad)),
    width: Math.round(box.width + a.pad * 2),
    height: Math.round(box.height + a.pad * 2),
  };
  // Take a full-page screenshot clipped to that rectangle and save deck/img/<name>.png.
  await page.screenshot({ path: resolve(IMG, a.name + ".png"), clip, fullPage: true, timeout: 180_000 });
  // Remember the aspect ratio.
  measured[a.name] = +(clip.width / clip.height).toFixed(4);
  console.log(`  ${a.name.padEnd(11)} ${clip.width}x${clip.height} css   aspect ${measured[a.name]}`);
}

// Close the browser and print the aspect table (paste it into build-deck.mjs).
await browser.close();

// The deck places images at their true aspect; printing them here means the build script and
// the captures can never quietly disagree about shape.
console.log("\nconst AR = " + JSON.stringify(measured, null, 2).replace(/"/g, "") + ";");
