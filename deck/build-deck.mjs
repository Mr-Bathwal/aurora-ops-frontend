// =====================================================================================
// FILE: deck/build-deck.mjs  -  GENERATES THE 15-SLIDE POWERPOINT (Aurora-Ops-Overview.pptx) FROM
// CODE
// =====================================================================================
// USAGE: node deck/build-deck.mjs [output-name.pptx]   (writes next to this file; default name
// Aurora-Ops-Overview.pptx)
// KEYWORDS: pptxgenjs (a Node library that writes .pptx), LAYOUT_WIDE = 13.333 x 7.5 inch 16:9
// slide, every position/size is in INCHES {x, y, w, h},
//           helper functions (slide, card, node, arrow, stat, shot, seg, icon, beam), HUES accent
// palette, base64-embedded PNG screenshots, speaker notes (addNotes), EBUSY fallback.
// STRUCTURE: (1) imports + palette + constants  (2) drawing helpers  (3) fifteen slide blocks, each
// wrapped in its own { ... } so every `const s` is local  (4) write the file.
// CROSS-Q: WHY generate the deck from code and not edit it by hand in PowerPoint?  A: it is
// reproducible and diff-able: change one constant (palette, spacing) and every slide follows.
// CROSS-Q: WHY draw the icons from shapes and not use an icon font or images?  A: no font/glyph
// needs to be installed on the presenting machine (see the icons comment below).
// HONEST NOTE: every number on the slides (11 tools, 3.4 s, 33 tools, 35 min vs 10 s, ~11 hrs/week,
// 10,000+ alerts ...) is TYPED TEXT in this file. Nothing here is computed from, or read out of,
// the running backend.
// HONEST NOTE: the deck is written for an EY-branded presentation (EY palette + logo image), which
// is why the header talks about the EY 'Input -> Inflection Point -> Output' beam.
/** Builds the Aurora Ops deck.
 *
 * ── The organising idea ──────────────────────────────────────────────────────────────────────
 * EY's brand device reads left to right as Input → Inflection Point → Output. That is also,
 * exactly, what this product does: a symptom goes in, judgement happens, a verified answer comes
 * out. So the device is not decoration here — it is the spine.
 *
 * ── Header system (a review correction) ──────────────────────────────────────────────────────
 * Every slide leads with a plain consulting TITLE — "Problem Statement", "How It Works",
 * "Architecture" — set large. The sharp one-liner is a SUBTITLE beneath it, deliberately smaller.
 * A catchy line as the main heading does not tell the room what the slide is about; a standard
 * title does, and the hook still lands one size down.
 *
 * ── Yellow, used for one thing (a review correction) ─────────────────────────────────────────
 * Yellow marks: the beam, flow arrows, a card's accent edge, a measured number, the Aurora row
 * in the comparison, and the closing thesis. It is NOT used to fill one node among its peers —
 * a single yellow box in a row of grey ones reads as accidental, so every diagram node is grey
 * and the flow is carried by yellow arrows instead.
 *
 * ── Every "title over content" pair keeps the title larger than its body. ────────────────────
 */
// Node ES-module imports: createRequire lets this .mjs file load a CommonJS-only package
// (pptxgenjs) with require(); readFileSync reads the PNGs; path helpers locate files relative to
// THIS file.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// `require` is rebuilt manually because ES modules do not have it. import.meta.url = URL of this
// file.
const require = createRequire(import.meta.url);
// pptxgenjs = the library that builds the .pptx (PowerPoint is a ZIP of XML; the library hides
// that).
const pptxgen = require("pptxgenjs");
// HERE = the folder of this script, so the img/ folder and the output file are found no matter
// which directory you run `node` from.
const HERE = dirname(fileURLToPath(import.meta.url));

// COLOUR TOKENS: pptxgenjs wants hex strings WITHOUT the '#', e.g. 'FFE600'.
/* ── EY palette ───────────────────────────────────────────────────────────────────────────── */
// C = the colour palette used everywhere (bg, panels, lines, yellow, text greys).
const C = {
  // bg = slide background (EY off-black).
  bg: "2E2E38",       // EY off-black — the ground for every slide
  // panel / panel2 = card fills (slightly lighter than the background so cards read as raised).
  panel: "3A3A46",
  panel2: "45454F",
  // line = card borders and thin rules.
  line: "56565F",
  // yellow = the one accent colour (beam, arrows, measured numbers).
  yellow: "FFE600",   // EY yellow
  white: "FFFFFF",
  // Three text greys: grey (body), muted (labels), dim (de-emphasised / 'No' cells).
  grey: "C7C7D0",
  muted: "9494A2",
  dim: "6E6E7C",
};
// F = font faces. Arial and Consolas are standard on Windows PowerPoint, so no font embedding is
// needed. Consolas = monospace for labels and numbers.
const F = { head: "Arial", body: "Arial", mono: "Consolas" };

// HUES: an ordered colour sequence for flow diagrams (box i always uses HUES[i], so a colour means
// the same stage on every slide).
/* ── Flow-stage palette ───────────────────────────────────────────────────────────────────────
 * EY's own brand is yellow-only, so a rainbow would read as un-EY. This sequence is anchored on
 * EY yellow and built from the product's actual palette — the mint and blue Aurora Ops really
 * uses — plus two harmonising tones. It is applied as an *accent* (a coloured left edge and
 * border on an otherwise charcoal box), never a fill, so the deck stays premium and legible.
 * One ordered sequence, used on every flow slide: box i takes HUES[i], so the colours mean the
 * same thing everywhere and a reader sees a consistent system rather than decoration. */
// yellow, mint, amber, blue, violet. Used only as thin edge accents, never as fills (see the
// comment above).
const HUES = ["FFE600", "34D6BE", "FF9F1C", "4AA8E8", "9E8CF0"]; // yellow · mint · amber · blue · violet

// AR = ASPECT RATIOS (width / height) of each screenshot PNG. shot() needs them to fit an image
// into a box WITHOUT stretching it.
const AR = {
  // HONEST NOTE: these ratios are hard-coded (they match the PNG pixel sizes in deck/img, e.g. ss-
  // console 1876 x 1022); if a screenshot is re-taken at another size they must be updated by hand.
  // ss-scene, chart and fleetgrid are listed but not used by any slide in this build.
  "ss-console": 1.8356, "ss-graph": 1.8148, "ss-dashboard": 1.8399,
  "ss-scene": 1.6252, "ss-hosts": 2.9537, "ss-run": 1.8407,
  chart: 1.9608, fleetgrid: 3.7742,
};

// img(name): reads deck/img/<name>.png and returns { data: 'image/png;base64,...' } - pptxgenjs
// embeds the bytes straight into the .pptx, so the finished deck has no external image links.
const img = (n) => ({ data: "image/png;base64," + readFileSync(resolve(HERE, "img", n + ".png")).toString("base64") });

// Create the presentation object; every slide is added to it, and it is written to disk at the very
// bottom.
const pres = new pptxgen();
// LAYOUT_WIDE = 13.333 x 7.5 inches (16:9). All coordinates below assume this size.
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
// Document metadata (shown in File > Info).
pres.author = "Gourav Kumar Bathwal";
pres.title = "Aurora Ops — Agentic IT Operations";

// THE BEAM: the brand device. A thin grey line, a small yellow square (the 'inflection point'),
// then a thick yellow bar - read left to right as Input -> Inflection -> Output.
/* ── The beam ─────────────────────────────────────────────────────────────────────────────── */

// beam(s, {x, y, w, scale}): s = the slide; scale lets the same shape be drawn larger on the title
// slide.
function beam(s, { x, y, w, scale = 1 }) {
  // Thickness of the thin segment (the input side)...
  const thin = 0.045 * scale;
  // ...thickness of the thick yellow segment (the output side)...
  const thick = 0.16 * scale;
  // ...and the side of the square knot.
  const knot = 0.15 * scale;
  // x position of the knot: 36% of the way along the beam.
  const inflect = x + w * 0.36;
  // Segment 1: thin grey rectangle, vertically centred on the thick bar.
  s.addShape(pres.ShapeType.rect, { x, y: y + (thick - thin) / 2, w: w * 0.36 - knot * 0.9, h: thin, fill: { color: C.dim }, line: { width: 0 } });
  // Segment 2: the yellow square (inflection point).
  s.addShape(pres.ShapeType.rect, { x: inflect - knot / 2, y: y + (thick - knot) / 2, w: knot, h: knot, fill: { color: C.yellow }, line: { width: 0 } });
  // Segment 3: thick yellow bar running to the right end.
  s.addShape(pres.ShapeType.rect, { x: inflect + knot * 0.7, y, w: x + w - (inflect + knot * 0.7), h: thick, fill: { color: C.yellow }, line: { width: 0 } });
}

// EY LOGO: a pre-made PNG whose background is the same colour as the slide, so it needs no
// transparency.
/* ── EY logo ───────────────────────────────────────────────────────────────────────────────────
 * The official EY logo (Beam over wordmark), supplied by the presenter for their own EY deck,
 * placed top-right on every slide. Its ground is EY off-black — the exact #2E2E38 of the deck —
 * so it drops in seamlessly with no cut-out rectangle and needs no transparency. */
// EY_AR = width/height of the logo PNG, used to keep it undistorted.
const EY_AR = 1522 / 1560; // measured off the trimmed asset
// Draws the logo top-right on a slide.
function eyMark(s) {
  // Fixed height 0.66 in...
  const h = 0.66;
  // ...so width follows from the aspect ratio.
  const w = h * EY_AR;
  // addImage places the PNG; x is computed so the logo's RIGHT edge sits at 12.68 in.
  s.addImage({ ...img("ey-logo"), x: 12.68 - w, y: 0.28, w, h });
}

// SHARED CHROME: parts every content slide repeats (title, subtitle, page number).
/* ── Shared chrome ────────────────────────────────────────────────────────────────────────── */

// Running page counter (title slide is page 1, so the first slide() call produces 02).
let page = 1;

/** Title big, subtitle smaller. A yellow kicker tick is the recurring accent, identical on every
 *  slide so the theme reads as deliberate rather than per-slide. */
// slide(title, subtitle): creates a slide with the standard header and page number, and returns it
// so the caller can add content.
function slide(title, subtitle, opts = {}) {
  // pres.addSlide() = new blank slide appended to the deck.
  const s = pres.addSlide();
  // Paint the background EY off-black.
  s.background = { color: C.bg };
  // Logo top-right.
  eyMark(s);

  // Small yellow tick above the title (the recurring 'kicker' accent).
  s.addShape(pres.ShapeType.rect, { x: 0.62, y: 0.6, w: 0.44, h: 0.055, fill: { color: C.yellow }, line: { width: 0 } });
  // Title text: large, bold, white. margin: 0 removes PowerPoint's default inner padding so the
  // coordinates are exact.
  s.addText(title, {
    x: 0.6, y: 0.72, w: 10.6, h: 0.56, margin: 0,
    // opts.titleSize ?? 30: use the override if given, otherwise 30 pt. (`??` only falls back on
    // null/undefined, not on 0.)
    fontFace: F.head, fontSize: opts.titleSize ?? 30, bold: true, color: C.white,
  });
  // Subtitle is optional.
  if (subtitle) {
    s.addText(subtitle, {
      x: 0.62, y: 1.32, w: 11.4, h: 0.4, margin: 0,
      fontFace: F.body, fontSize: 15, color: C.grey,
    });
  }

  // Increment first, then print: page numbers start at 02.
  page += 1;
  // Short yellow rule above the page number.
  s.addShape(pres.ShapeType.line, { x: 12.06, y: 7.04, w: 0.42, h: 0, line: { color: C.yellow, width: 1.25 } });
  // Page number zero-padded to two digits ('02').
  s.addText(String(page).padStart(2, "0"), {
    x: 11.9, y: 7.1, w: 0.75, h: 0.24, margin: 0,
    fontFace: F.mono, fontSize: 10, color: C.muted, align: "right",
  });
  // Return the slide so the slide block can draw on it.
  return s;
}

// card(): a panel (rectangle) with an optional coloured left-edge accent.
function card(s, { x, y, w, h, fill = C.panel, accent = false, hue = null }) {
  // Edge colour = hue if given, else yellow when accent is true, else none.
  const edge = hue || (accent ? C.yellow : null);
  // The panel rectangle: filled, with a border (coloured when it has an accent).
  s.addShape(pres.ShapeType.rect, { x, y, w, h, fill: { color: fill }, line: { color: edge ? edge : C.line, width: edge ? 0.9 : 0.75 } });
  // Thin coloured bar on the left edge (the accent).
  if (edge) s.addShape(pres.ShapeType.rect, { x, y, w: 0.055, h, fill: { color: edge }, line: { width: 0 } });
}

/** All nodes grey now — see the yellow note in the file header. Titled nodes keep the title
 *  larger than the sub-label. */
// node(): a labelled box in a flow diagram - a title, an optional mono sub-label, an optional
// coloured edge, and an optional 'done' check.
function node(s, { x, y, w, h, title, sub, hue = null, accent = false, done = false }) {
  // `hue` is the flow-stage colour; `accent` is legacy shorthand for the yellow one.
  // Same edge-colour rule as card().
  const edge = hue || (accent ? C.yellow : null);
  // Box body.
  s.addShape(pres.ShapeType.rect, {
    x, y, w, h,
    fill: { color: C.panel },
    line: { color: edge || C.line, width: edge ? 1.25 : 1 },
  });
  // A coloured left edge (not a solid fill) marks the box's stage in the flow — legible title,
  // consistent with the deck's card accent, and no lone solid-colour box.
  // Coloured left strip marks the stage (an accent, not a fill).
  if (edge) s.addShape(pres.ShapeType.rect, { x, y, w: 0.07, h, fill: { color: edge }, line: { width: 0 } });
  // A small check marks a box as handled — the quiet, solved counterpart to an accented one.
  // `done`: draw a small grey tick in the corner = 'this step is already solved' (used for Detect
  // on the problem slide).
  if (done) {
    // The tick is two short line segments drawn with seg().
    seg(s, x + w - 0.4, y + 0.28, x + w - 0.32, y + 0.36, 2.2, C.grey);
    seg(s, x + w - 0.32, y + 0.36, x + w - 0.18, y + 0.2, 2.2, C.grey);
  }
  // Title text, centred. If there is no sub-label it is vertically centred in the box.
  s.addText(title, {
    x: x + 0.12, y: y + (sub ? 0.12 : (h - 0.42) / 2), w: w - 0.24, h: 0.42, margin: 0,
    fontFace: F.head, fontSize: 12.5, bold: true, color: C.white, align: "center",
  });
  // Sub-label (mono, smaller than the title).
  if (sub) {
    s.addText(sub, {
      x: x + 0.1, y: y + 0.58, w: w - 0.2, h: 0.46, margin: 0,
      fontFace: F.mono, fontSize: 9, color: edge ? C.grey : C.muted, align: "center", lineSpacing: 12,
    });
  }
}

// arrow(): a horizontal line with a triangle head at the end.
function arrow(s, { x, y, w, color = C.muted }) {
  s.addShape(pres.ShapeType.line, { x, y, w, h: 0, line: { color, width: 1.5, endArrowType: "triangle" } });
}

// stat(): a big yellow number with a small caption underneath.
function stat(s, { x, y, w, value, label, size = 40 }) {
  // The number (default 40 pt).
  s.addText(value, { x, y, w, h: 0.64, margin: 0, fontFace: F.head, fontSize: size, bold: true, color: C.yellow });
  // The caption, placed 0.68 in below the number.
  s.addText(label, { x, y: y + 0.68, w, h: 0.6, margin: 0, fontFace: F.body, fontSize: 11.5, color: C.grey, lineSpacing: 15 });
}

// shot(): a screenshot inside a framed card with a caption, scaled to fit while keeping its aspect
// ratio.
function shot(s, name, { x, y, w, h, label }) {
  // Usable width inside the frame.
  const boxW = w - 0.24;
  // Usable height = frame minus the top bar, padding and caption area.
  const boxH = h - 0.06 - 0.18 - (label ? 0.36 : 0.12);
  // Fit: take the width that fits, but never taller than the box allows (min of the two)...
  const iw = Math.min(boxW, boxH * AR[name]);
  // ...then derive the matching height from the aspect ratio AR[name], so the picture is never
  // stretched.
  const ih = iw / AR[name];
  // Frame.
  s.addShape(pres.ShapeType.rect, { x, y, w, h, fill: { color: C.panel }, line: { color: C.line, width: 0.75 } });
  // Yellow strip on top of the frame.
  s.addShape(pres.ShapeType.rect, { x, y, w, h: 0.06, fill: { color: C.yellow }, line: { width: 0 } });
  // The PNG itself, centred in the frame.
  s.addImage({ ...img(name), x: x + (w - iw) / 2, y: y + 0.18 + (boxH - ih) / 2, w: iw, h: ih });
  // Caption, if a label was passed.
  if (label) {
    // toUpperCase + charSpacing = the small-caps look.
    s.addText(label.toUpperCase(), {
      x: x + 0.16, y: y + h - 0.34, w: w - 0.32, h: 0.24, margin: 0,
      fontFace: F.mono, fontSize: 9, bold: true, color: C.muted, charSpacing: 1.2,
    });
  }
}

// ICONS: built from primitive shapes (circles, rectangles, lines), not fonts or images - so they
// render the same on any machine.
/* ── Icons ────────────────────────────────────────────────────────────────────────────────────
 * Drawn from primitive shapes rather than a font, so nothing depends on a glyph being installed.
 * A yellow ring, and a simple white mark inside it. `seg` draws a line between any two points by
 * placing its bounding box at the min corner and flipping to get the direction. */
// seg(): draw a straight line between two points. pptxgenjs lines are defined by a bounding box, so
// we place the box at the minimum corner and FLIP it (flipH / flipV) when the line runs the other
// way.
function seg(s, x1, y1, x2, y2, w = 2, col = C.white) {
  // A line shape...
  s.addShape(pres.ShapeType.line, {
    // ...whose box starts at the min x/min y...
    x: Math.min(x1, x2), y: Math.min(y1, y2),
    // ...with width/height = the distance (|| 0.001 avoids a 0-sized box for perfectly horizontal
    // or vertical lines)...
    w: Math.abs(x2 - x1) || 0.001, h: Math.abs(y2 - y1) || 0.001,
    // ...round line caps...
    line: { color: col, width: w, capType: "rnd" },
    // ...and flipped when x2 < x1 or y2 < y1.
    flipH: x2 < x1, flipV: y2 < y1,
  });
}

// icon(s, kind, cx, cy, r, hue): a ring of radius r centred at (cx, cy) with a small glyph inside
// chosen by `kind`.
function icon(s, kind, cx, cy, r = 0.28, hue = C.yellow) {
  // The ring: an ellipse with no fill and a coloured outline.
  s.addShape(pres.ShapeType.ellipse, { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r, fill: { type: "none" }, line: { color: hue, width: 1.75 } });
  // sq(): helper that draws a tiny white square (used by the 'grid' icon).
  const sq = (x, y) => s.addShape(pres.ShapeType.rect, { x, y, w: 0.07, h: 0.07, fill: { color: C.white }, line: { width: 0 } });
  // switch on the icon kind; each case draws its own little picture.
  switch (kind) {
    // 'input' = a terminal prompt (>_) from two slanted lines and an underscore.
    case "input": // a terminal prompt  ›_
      seg(s, cx - 0.08, cy - 0.08, cx - 0.005, cy);
      seg(s, cx - 0.005, cy, cx - 0.08, cy + 0.08);
      seg(s, cx + 0.02, cy + 0.09, cx + 0.11, cy + 0.09);
      break;
    // 'decision' = a diamond outline (a flowchart decision).
    case "decision": // a decision diamond
      s.addShape(pres.ShapeType.diamond, { x: cx - 0.1, y: cy - 0.1, w: 0.2, h: 0.2, fill: { type: "none" }, line: { color: C.white, width: 2 } });
      break;
    // 'output' = a checkmark.
    case "output": // a checkmark
      seg(s, cx - 0.11, cy + 0.0, cx - 0.03, cy + 0.09, 2.5);
      seg(s, cx - 0.03, cy + 0.09, cx + 0.12, cy - 0.1, 2.5);
      break;
    // 'grid' = four squares (several specialists).
    case "grid": // three-plus specialists — a 2×2 grid
      sq(cx - 0.09, cy - 0.09); sq(cx + 0.02, cy - 0.09); sq(cx - 0.09, cy + 0.02); sq(cx + 0.02, cy + 0.02);
      break;
    // 'branch' = one line splitting in two (routing).
    case "branch": // routing — one line forking to two
      seg(s, cx - 0.11, cy, cx - 0.01, cy);
      seg(s, cx - 0.01, cy, cx + 0.1, cy - 0.08);
      seg(s, cx - 0.01, cy, cx + 0.1, cy + 0.08);
      break;
    // 'check' = a tick (acts, then verifies).
    case "check": // acts then verifies
      seg(s, cx - 0.1, cy + 0.0, cx - 0.03, cy + 0.08, 2.4);
      seg(s, cx - 0.03, cy + 0.08, cx + 0.11, cy - 0.09, 2.4);
      break;
    // 'eye' = an eye shape + yellow pupil (every step visible).
    case "eye": // every step visible
      s.addShape(pres.ShapeType.ellipse, { x: cx - 0.13, y: cy - 0.08, w: 0.26, h: 0.16, fill: { type: "none" }, line: { color: C.white, width: 1.6 } });
      s.addShape(pres.ShapeType.ellipse, { x: cx - 0.032, y: cy - 0.032, w: 0.064, h: 0.064, fill: { color: C.yellow }, line: { width: 0 } });
      break;
    // 'shield' = a downward-pointing V outline (works behind firewalls).
    case "shield": // works behind firewalls
      seg(s, cx - 0.1, cy - 0.09, cx + 0.1, cy - 0.09, 1.9);
      seg(s, cx - 0.1, cy - 0.09, cx, cy + 0.12, 1.9);
      seg(s, cx + 0.1, cy - 0.09, cx, cy + 0.12, 1.9);
      break;
    // 'lock' = a small box with a shackle.
    case "lock": // read-only by default
      s.addShape(pres.ShapeType.rect, { x: cx - 0.09, y: cy - 0.01, w: 0.18, h: 0.12, fill: { type: "none" }, line: { color: C.white, width: 1.6 } });
      seg(s, cx - 0.05, cy - 0.01, cx - 0.05, cy - 0.07, 1.6);
      seg(s, cx - 0.05, cy - 0.07, cx + 0.05, cy - 0.07, 1.6);
      seg(s, cx + 0.05, cy - 0.07, cx + 0.05, cy - 0.01, 1.6);
      break;
    // 'network' = a centre dot joined to three satellite dots.
    case "network": { // correlate across machines — a centre node linked to three satellites
      const dot = (x, y, fill = C.white) => s.addShape(pres.ShapeType.ellipse, { x: x - 0.028, y: y - 0.028, w: 0.056, h: 0.056, fill: { color: fill }, line: { width: 0 } });
      const pts = [[cx - 0.12, cy - 0.09], [cx + 0.12, cy - 0.09], [cx, cy + 0.12]];
      pts.forEach(([px, py]) => seg(s, cx, cy, px, py, 1.5, C.white));
      pts.forEach(([px, py]) => dot(px, py, C.yellow));
      dot(cx, cy);
      break;
    }
    // 'layers' = three stacked bars (logs from many platforms).
    case "layers": // read logs from many platforms — three stacked records
      [-0.09, 0.0, 0.09].forEach((dy) => s.addShape(pres.ShapeType.rect, { x: cx - 0.11, y: cy + dy - 0.018, w: 0.22, h: 0.036, fill: { color: dy === -0.09 ? C.yellow : C.white }, line: { width: 0 } }));
      break;
    // 'expand' = four arrowheads pointing outward (wider action).
    case "expand": // widen safe action — four arrowheads pushing outward
      seg(s, cx, cy, cx - 0.11, cy - 0.11, 1.7); seg(s, cx - 0.11, cy - 0.11, cx - 0.04, cy - 0.11, 1.7); seg(s, cx - 0.11, cy - 0.11, cx - 0.11, cy - 0.04, 1.7);
      seg(s, cx, cy, cx + 0.11, cy - 0.11, 1.7); seg(s, cx + 0.11, cy - 0.11, cx + 0.04, cy - 0.11, 1.7); seg(s, cx + 0.11, cy - 0.11, cx + 0.11, cy - 0.04, 1.7);
      seg(s, cx, cy, cx - 0.11, cy + 0.11, 1.7); seg(s, cx - 0.11, cy + 0.11, cx - 0.04, cy + 0.11, 1.7); seg(s, cx - 0.11, cy + 0.11, cx - 0.11, cy + 0.04, 1.7);
      seg(s, cx, cy, cx + 0.11, cy + 0.11, 1.7); seg(s, cx + 0.11, cy + 0.11, cx + 0.04, cy + 0.11, 1.7); seg(s, cx + 0.11, cy + 0.11, cx + 0.11, cy + 0.04, 1.7);
      break;
  }
}

// SLIDE 1 - TITLE. Uses pres.addSlide() directly (not slide()), so it has no header, no page
// number; just the beam, big title and the author line.
/* ══════════════════════════ 01 — TITLE ══════════════════════════ */
{
  const s = pres.addSlide();
  // Same background colour as every slide.
  s.background = { color: C.bg };
  eyMark(s);
  // Small yellow caps tagline above the beam.
  s.addText("AUTOMATING THE JUDGEMENT", { x: 0.92, y: 1.82, w: 9, h: 0.28, margin: 0, fontFace: F.mono, fontSize: 11.5, bold: true, color: C.yellow, charSpacing: 2.8 });
  // The beam device, scaled up 1.5x.
  beam(s, { x: 0.9, y: 2.28, w: 4.4, scale: 1.5 });
  // Product name in 60 pt.
  s.addText("Aurora Ops", { x: 0.86, y: 2.84, w: 11, h: 1.12, margin: 0, fontFace: F.head, fontSize: 60, bold: true, color: C.white });
  // Subtitle in yellow.
  s.addText("Agentic IT Operations", { x: 0.9, y: 4.02, w: 11, h: 0.5, margin: 0, fontFace: F.head, fontSize: 23, color: C.yellow });
  // One-line promise: symptom in -> judgement -> verified answer.
  s.addText("A symptom goes in. Judgement happens. A verified answer comes out.", { x: 0.9, y: 4.68, w: 9.6, h: 0.4, margin: 0, fontFace: F.body, fontSize: 14, color: C.grey });
  // Thin divider line.
  s.addShape(pres.ShapeType.line, { x: 0.9, y: 5.56, w: 3.2, h: 0, line: { color: C.line, width: 1 } });
  // Author name.
  s.addText("Gourav Kumar Bathwal", { x: 0.9, y: 5.72, w: 6, h: 0.3, margin: 0, fontFace: F.mono, fontSize: 11.5, color: C.muted });
}

// SLIDE 2 - PROBLEM STATEMENT: a 3-step flow (Detect -> Diagnose -> Act & verify) with only the
// first marked 'solved', then three big statistics.
/* ══════════════════════════ 02 — PROBLEM STATEMENT ══════════════════════════ */
{
  // slide(title, subtitle) draws the header and returns the slide.
  const s = slide("Problem Statement", "Detection is solved — judgement is not.");

  // Data for the three flow boxes: [title, sub-label].
  const stages = [
    ["Detect", "automated since the 1990s"],
    ["Diagnose", "still done by a person"],
    ["Act & verify", "still done by a person"],
  ];
  // Detect is the solved one (a quiet check); Diagnose and Act & verify are the unsolved gap the
  // product fills, so they carry the yellow accent. The arrows run yellow, leading the eye out of
  // the handled step and into the gap — which is exactly the slide's argument.
  // forEach over the stages; `x` spaces the boxes 4.05 in apart.
  stages.forEach(([t, sub], i) => {
    const x = 0.62 + i * 4.05;
    // node(): done only for the first (Detect). hue = HUES[i] = that stage's colour.
    node(s, { x, y: 2.34, w: 3.5, h: 1.12, title: t, sub, hue: HUES[i], done: i === 0 });
    // An arrow between boxes - skipped after the last one (i < 2).
    if (i < 2) arrow(s, { x: x + 3.6, y: 2.9, w: 0.35, color: HUES[i] });
  });
  // Caption under the unsolved boxes (positioned with x/y in inches).
  s.addText("Still a person — the judgement Aurora Ops automates.", {
    x: 4.67, y: 3.66, w: 8.0, h: 0.28, margin: 0, fontFace: F.mono, fontSize: 10, color: C.yellow, charSpacing: 0.5,
  });

  // Proofread: each label now reads as a complete sentence with its number, so "under 5%"
  // is never left dangling next to an incomplete phrase.
  // Data for the three statistics: [big value, caption]. \n inside the caption = forced line break.
  const stats = [
    ["10,000+", "alerts reach the average\noperations team every day"],
    ["Under 5%", "of those alerts actually\nneed a human to act"],
    ["44%", "of organisations had an outage\nfrom an alert they had ignored"],
  ];
  // stat() draws each number + caption; x spaced like the boxes above.
  stats.forEach(([v, l], i) => stat(s, { x: 0.62 + i * 4.05, y: 4.2, w: 3.75, value: v, label: l, size: 34 }));

  // Source line for the statistics (small, dim).
  s.addText("Source: 2026 State of Production Reliability survey — 1,039 SRE, DevOps and IT operations practitioners.", {
    x: 0.62, y: 6.56, w: 10.5, h: 0.3, margin: 0, fontFace: F.mono, fontSize: 9, color: C.dim,
  });
  // Speaker notes: text shown in PowerPoint's presenter view; not visible on the slide itself.
  s.addNotes("Sit on the third statistic. That outage was not caused by missing information — somebody had already been told, and had learned to stop listening.");
}

// SLIDE 3 - WHY IT PERSISTS: a four-step cause chain, then three explanatory cards.
/* ══════════════════════════ 03 — WHY IT PERSISTS ══════════════════════════ */
{
  const s = slide("Why It Persists", "More monitoring made the problem worse.");

  // [title, sub-label] for the four chain boxes (More monitoring -> More alerts -> Muted ->
  // Outages).
  const chain = [
    ["More monitoring", "every system gains an alarm"],
    ["More alerts", "thousands a day, mostly noise"],
    ["Alerts get muted", "a rational response to noise"],
    ["Outages", "the real one was in the pile"],
  ];
  // Lay the boxes out 3.06 in apart with an arrow between each pair.
  chain.forEach(([t, sub], i) => {
    const x = 0.62 + i * 3.06;
    node(s, { x, y: 2.32, w: 2.62, h: 1.18, title: t, sub, hue: HUES[i] });
    if (i < 3) arrow(s, { x: x + 2.68, y: 2.91, w: 0.3, color: HUES[i] });
  });

  // Three 'why' cards: [heading, paragraph].
  const why = [
    ["It does not scale", "Every new machine multiplies the same manual checking. Headcount is the only lever anyone has."],
    ["It is knowledge-gated", "A senior engineer knows which six things to check. A junior does not, so the ticket escalates."],
    ["Tools stop one step short", "A dashboard says CPU is 94%. It cannot say which process, why, or whether it matters."],
  ];
  // Each card: panel (card()), a bold heading, then body text.
  why.forEach(([t, b], i) => {
    const x = 0.62 + i * 4.05;
    card(s, { x, y: 4.16, w: 3.72, h: 2.14, hue: HUES[i] });
    s.addText(t, { x: x + 0.34, y: 4.44, w: 3.14, h: 0.34, margin: 0, fontFace: F.head, fontSize: 15, bold: true, color: C.white });
    s.addText(b, { x: x + 0.34, y: 4.92, w: 3.1, h: 1.24, margin: 0, fontFace: F.body, fontSize: 11.5, color: C.grey, lineSpacing: 16 });
  });
  // Notes for the presenter.
  s.addNotes("The problem is not that IT is slow. It is that the obvious fix — more monitoring — is what produced the current failure mode.");
}

// SLIDE 4 - OUR SOLUTION: the beam spans the slide; three stage blocks hang under it: Input,
// Inflection (judgement), Output.
/* ══════════════════════════ 04 — SOLUTION ══════════════════════════ */
{
  const s = slide("Our Solution", "Input · Judgement · Verified output.");

  // A large beam across the slide, scaled 1.9x.
  beam(s, { x: 0.62, y: 2.5, w: 11.9, scale: 1.9 });

  // [icon kind, tag, heading, body, x position] for each of the three stages.
  const parts = [
    ["input", "Input", "You describe the symptom", "“Disk is nearly full”, in your own words —\nnot a command, not the name of an agent.", 0.62],
    ["decision", "Inflection", "Judgement happens here", "Which checks matter, in what order, and what\nthe results mean. The part nobody automated.", 4.86],
    ["output", "Output", "A verified answer", "Plain language, a one-word verdict, and the full\nrecord of every step it took to get there.", 9.1],
  ];
  // For each stage: cx = the centre x for its icon and the vertical drop line.
  parts.forEach(([ic, tag, head, body, x], i) => {
    const cx = x + 0.31;
    // A coloured drop from the beam down into each block — the connection that ties the spine to
    // the three stages, in that stage's hue, so the blocks read as one flow rather than three
    // separate text columns.
    // A short coloured vertical line (with arrowhead) from the beam down to the block, in that
    // stage's colour.
    s.addShape(pres.ShapeType.line, { x: cx, y: 2.84, w: 0, h: 0.26, line: { color: HUES[i], width: 1.6, endArrowType: "triangle" } });
    // The stage icon, ring in the stage colour.
    icon(s, ic, cx, 3.42, 0.3, HUES[i]);
    // Small caps tag (INPUT / INFLECTION / OUTPUT).
    s.addText(tag.toUpperCase(), {
      x: x + 0.78, y: 3.22, w: 3.0, h: 0.26, margin: 0,
      fontFace: F.mono, fontSize: 10, bold: true, color: HUES[i], charSpacing: 1.8,
    });
    // Bold heading...
    s.addText(head, { x: x + 0.78, y: 3.47, w: 3.4, h: 0.32, margin: 0, fontFace: F.head, fontSize: 15, bold: true, color: C.white });
    // ...and a grey explanation paragraph.
    s.addText(body, { x, y: 4.28, w: 3.9, h: 0.9, margin: 0, fontFace: F.body, fontSize: 11.5, color: C.grey, lineSpacing: 16 });
  });

  // Takeaway line in yellow.
  s.addText("The middle block is the product. Everything either side of it already exists.", {
    x: 0.62, y: 5.94, w: 10, h: 0.34, margin: 0, fontFace: F.head, fontSize: 14, bold: true, color: C.yellow,
  });
  // Presenter note.
  s.addNotes("Point at the yellow square. Input and output are commodity — a text box and a report. The judgement between them is what had no automation before agents.");
}

// SLIDE 5 - HOW IT WORKS: left card = the agent loop (model decides -> code runs it -> repeat);
// right card = one measured run.
/* ══════════════════════════ 05 — HOW IT WORKS ══════════════════════════ */
{
  const s = slide("How It Works", "The agent chooses its own next step.");

  // Left card with a yellow accent edge.
  card(s, { x: 0.62, y: 2.16, w: 6.1, h: 4.16, accent: true });
  s.addText("THE LOOP INSIDE ONE AGENT", { x: 0.96, y: 2.44, w: 5.2, h: 0.26, margin: 0, fontFace: F.mono, fontSize: 9.5, bold: true, color: C.muted, charSpacing: 1.4 });
  // Box 1: the LLM chooses the next tool (this is the ReAct / tool-calling idea).
  node(s, { x: 1.5, y: 2.94, w: 4.3, h: 0.9, title: "The model decides", sub: "which tool to call next", hue: HUES[0] });
  // Box 2: our Python code executes that tool and returns a real reading.
  node(s, { x: 1.5, y: 4.62, w: 4.3, h: 0.9, title: "Your code runs it", sub: "a real reading from the machine", hue: HUES[1] });
  // Two arrows form a loop: down on the left...
  s.addShape(pres.ShapeType.line, { x: 2.2, y: 3.84, w: 0, h: 0.78, line: { color: C.yellow, width: 1.5, endArrowType: "triangle" } });
  // ...and back up on the right (beginArrowType puts the head at the start of the line).
  s.addShape(pres.ShapeType.line, { x: 5.1, y: 3.84, w: 0, h: 0.78, line: { color: C.yellow, width: 1.5, beginArrowType: "triangle" } });
  // Loop caption.
  s.addText("repeats until it has seen enough", { x: 1.5, y: 5.68, w: 4.3, h: 0.28, margin: 0, fontFace: F.mono, fontSize: 9.5, color: C.muted, align: "center" });

  // Right card.
  card(s, { x: 7.02, y: 2.16, w: 5.7, h: 4.16, accent: true });
  s.addText("ONE REAL RUN, MEASURED", { x: 7.36, y: 2.44, w: 5, h: 0.26, margin: 0, fontFace: F.mono, fontSize: 9.5, bold: true, color: C.yellow, charSpacing: 1.4 });
  // Three facts about 'one real run, measured' (11 tools, 3.4 s, one-word verdict). HONEST NOTE:
  // they are typed into this file by hand - not read from the app.
  const facts = [
    ["11", "tools called, each chosen by the model"],
    ["3.4s", "start to a verified report"],
    ["1", "word verdict — healthy, warning or critical"],
  ];
  // Each fact: a big yellow number plus a caption; y steps down 1.02 in per row.
  facts.forEach(([v, l], i) => {
    const y = 2.98 + i * 1.02;
    s.addText(v, { x: 7.36, y, w: 1.5, h: 0.56, margin: 0, fontFace: F.head, fontSize: 27, bold: true, color: C.yellow });
    s.addText(l, { x: 9.0, y: y + 0.12, w: 3.4, h: 0.52, margin: 0, fontFace: F.body, fontSize: 11.5, color: C.grey, lineSpacing: 15 });
  });
  // Footnote: three specialist agents (health, logs, backup) and a router that picks one.
  s.addText("Three specialists exist — health, logs, backup. A router reads your request and picks one.", {
    x: 7.36, y: 5.94, w: 5.0, h: 0.4, margin: 0, fontFace: F.body, fontSize: 11, color: C.muted, lineSpacing: 15,
  });
  // Presenter note: the model, not the code, chose the follow-up check.
  s.addNotes("If asked whether this is really agentic: nothing in the code says high memory should trigger a process check. The model chose that from what it had just read.");
}

// SLIDE 6 - ORCHESTRATION: left = router picking one of three specialist agents; right = diagnose
// -> decide -> act -> verify pipeline.
/* ══════════════════════════ 06 — ORCHESTRATION ══════════════════════════ */
{
  const s = slide("Orchestration", "Inside, the AI decides — between, we do.");

  // Left card.
  card(s, { x: 0.62, y: 2.16, w: 5.86, h: 4.22, accent: true });
  s.addText("PICKING ONE SPECIALIST", { x: 0.96, y: 2.44, w: 5, h: 0.26, margin: 0, fontFace: F.mono, fontSize: 9.5, bold: true, color: C.muted, charSpacing: 1.4 });
  // The router node.
  node(s, { x: 1.0, y: 3.7, w: 1.9, h: 1.1, title: "Router", sub: "reads your words", hue: HUES[0] });
  // Short horizontal connector...
  s.addShape(pres.ShapeType.line, { x: 2.9, y: 4.25, w: 0.45, h: 0, line: { color: C.line, width: 1.5 } });
  // ...into a vertical bar from which three arrows fan out.
  s.addShape(pres.ShapeType.line, { x: 3.35, y: 3.29, w: 0, h: 1.92, line: { color: C.line, width: 1.5 } });
  // The three specialists; cy spaces them 0.96 in apart, each drawn with an arrow and a node.
  ["System Health", "Log Analyzer", "Backup & DR"].forEach((t, i) => {
    const cy = 3.29 + i * 0.96;
    arrow(s, { x: 3.35, y: cy, w: 0.5, color: HUES[i] });
    node(s, { x: 3.85, y: cy - 0.38, w: 2.25, h: 0.76, title: t, hue: HUES[i] });
  });

  // Right card.
  card(s, { x: 6.86, y: 2.16, w: 5.86, h: 4.22, accent: true });
  s.addText("DIAGNOSE · DECIDE · ACT · VERIFY", { x: 7.2, y: 2.44, w: 5, h: 0.26, margin: 0, fontFace: F.mono, fontSize: 9.5, bold: true, color: C.yellow, charSpacing: 1.4 });
  // The four stages of the remediation flow: diagnose, decide (does it need a fix?), remediate,
  // verify - it follows the backend's LangGraph auto-ops graph, with the fix step skipped on 'no'.
  const steps = ["Read the evidence", "Does it need a fix?", "Take the fix", "Check it actually worked"];
  // Draw each stage as a node with a short downward arrow to the next one.
  steps.forEach((t, i) => {
    node(s, { x: 7.3, y: 2.86 + i * 0.8, w: 5.0, h: 0.58, title: t, hue: HUES[i] });
    if (i < 3) s.addShape(pres.ShapeType.line, { x: 9.8, y: 3.44 + i * 0.8, w: 0, h: 0.22, line: { color: HUES[i], width: 1.4, endArrowType: "triangle" } });
  });
  // Caption: when no fix is needed the graph goes straight to verify.
  s.addText("No fix needed? It skips straight to verifying.", {
    x: 7.3, y: 6.14, w: 5.0, h: 0.24, margin: 0, fontFace: F.mono, fontSize: 9.5, color: C.dim, align: "center",
  });
  // Presenter note.
  s.addNotes("Left: you do not need to know which specialist owns your problem. Right: the fix is skipped when the diagnosis does not call for it — and the last step checks the work rather than assuming it.");
}

// SLIDE 7 - FEATURES: six cards in a 3 x 2 grid, each with an icon, a title and a one-line
// description.
/* ══════════════════════════ 07 — FEATURES ══════════════════════════ */
{
  const s = slide("Features", "Built as a product, not a prototype.");

  // [icon kind, title, description] for the six features.
  const feats = [
    ["grid", "Three specialists", "Health, logs, backup — each holds only its own tools."],
    ["branch", "Plain-English routing", "Describe a symptom; it picks the right agent for you."],
    ["check", "Acts, then verifies", "Takes the fix and confirms it actually worked."],
    ["eye", "Every step visible", "The full record of what it ran and what came back."],
    ["shield", "Works behind firewalls", "The machine calls out; nothing inbound is opened."],
    ["lock", "Read-only by default", "Only one agent can change anything, and only backups."],
  ];
  // x = column (i % 3), y = row (floor(i / 3)): this is the usual way to turn a flat list into a
  // grid.
  feats.forEach(([ic, t, b], i) => {
    const x = 0.62 + (i % 3) * 4.05;
    const y = 2.12 + Math.floor(i / 3) * 2.2;
    // Cycle through the five hues.
    const hue = HUES[i % HUES.length];
    // Card, icon, title, description.
    card(s, { x, y, w: 3.72, h: 1.94, hue });
    icon(s, ic, x + 0.55, y + 0.5, 0.24, hue);
    s.addText(t, { x: x + 0.34, y: y + 0.88, w: 3.14, h: 0.34, margin: 0, fontFace: F.head, fontSize: 14, bold: true, color: C.white });
    s.addText(b, { x: x + 0.34, y: y + 1.26, w: 3.1, h: 0.56, margin: 0, fontFace: F.body, fontSize: 11, color: C.grey, lineSpacing: 15 });
  });
}

// SLIDE 8 - FLEET CONNECTIVITY: shows that the managed machine calls the server (outbound only),
// which is why it works behind firewalls.
/* ══════════════════════════ 08 — FLEET CONNECTIVITY ══════════════════════════ */
{
  const s = slide("Fleet Connectivity", "They call us — we never call them.");

  // Left card = our server.
  card(s, { x: 0.62, y: 2.4, w: 4.3, h: 2.72, hue: HUES[0] });
  s.addText("OUR SERVER", { x: 0.96, y: 2.64, w: 3.6, h: 0.3, margin: 0, fontFace: F.head, fontSize: 15, bold: true, color: C.white });
  s.addText("Pins a job to a list, then waits.\n\nNever leaves the building.", { x: 0.96, y: 3.18, w: 3.6, h: 1.6, margin: 0, fontFace: F.body, fontSize: 12, color: C.grey, lineSpacing: 18 });

  // Right card = the customer's machine.
  card(s, { x: 8.42, y: 2.4, w: 4.3, h: 2.72, hue: HUES[1] });
  s.addText("THEIR MACHINE", { x: 8.76, y: 2.64, w: 3.6, h: 0.3, margin: 0, fontFace: F.head, fontSize: 15, bold: true, color: C.white });
  s.addText("A small program asks every 3 seconds.\n\nDoes the work locally.", { x: 8.76, y: 3.18, w: 3.6, h: 1.6, margin: 0, fontFace: F.body, fontSize: 12, color: C.grey, lineSpacing: 18 });

  // Three labelled arrows between the cards: enrol once -> poll every 3 s -> post the answer.
  // [label, y position].
  const hops = [
    ["Enrol — once, with a one-time pass", 2.86],
    ["Anything for me? — every 3 seconds", 3.6],
    ["Here is the answer", 4.34],
  ];
  // Draw each arrow with its label above it.
  hops.forEach(([label, y]) => {
    s.addShape(pres.ShapeType.line, { x: 5.08, y, w: 3.26, h: 0, line: { color: C.yellow, width: 1.6, beginArrowType: "triangle" } });
    s.addText(label, { x: 5.08, y: y - 0.34, w: 3.26, h: 0.28, margin: 0, fontFace: F.mono, fontSize: 9.5, color: C.yellow, align: "center" });
  });

  // A themed takeaway strip instead of the old crossed-out line: a full-width panel that states
  // the security property directly, with the load-bearing word in yellow.
  card(s, { x: 0.62, y: 5.5, w: 12.1, h: 0.72, hue: HUES[1] });
  // Rich text: an ARRAY of runs, each with its own colour, so one word ('their') can be yellow and
  // bold inside a sentence.
  s.addText([
    { text: "Every connection starts on ", options: { color: C.grey } },
    { text: "their", options: { color: C.yellow, bold: true } },
    { text: " side — nothing inbound is ever opened, so it crosses any firewall.", options: { color: C.grey } },
  ], { x: 0.62, y: 5.5, w: 12.1, h: 0.72, margin: 0, fontFace: F.body, fontSize: 13, align: "center", valign: "middle" });
  // Presenter note.
  s.addNotes("This answers 'how would you ever get into a customer's network?'. You do not. They come to you, and that is why no firewall change is needed.");
}

// SLIDE 9 - APPLICATION SNAPSHOTS: a 2 x 2 grid of real screenshots from deck/img (made by prep-
// shots.mjs).
/* ══════════════════════════ 09 — APPLICATION SNAPSHOTS ══════════════════════════ */
{
  const s = slide("Application Snapshots", "The running product, not mockups.");

  // Grid constants: box width/height, gaps, and the origin.
  const BW = 5.9, BH = 2.34, GX = 0.3, GY = 0.2, X0 = 0.62, Y0 = 1.94;
  // cell(col, row) returns the {x, y, w, h} of a grid cell.
  const cell = (c, r) => ({ x: X0 + c * (BW + GX), y: Y0 + r * (BH + GY), w: BW, h: BH });
  // shot() places each screenshot with a caption.
  shot(s, "ss-console",   { ...cell(0, 0), label: "Run an agent — ask on the left, watch on the right" });
  shot(s, "ss-graph",     { ...cell(1, 0), label: "The remediation chain the backend actually walks" });
  shot(s, "ss-dashboard", { ...cell(0, 1), label: "Every run recorded, scored and broken down" });
  shot(s, "ss-hosts",     { ...cell(1, 1), label: "The fleet — enrolled machines, and pending ones" });
}

// SLIDE 10 - INSIDE A RUN: one large screenshot of a single agent run.
/* ══════════════════════════ 10 — INSIDE A RUN ══════════════════════════ */
{
  const s = slide("Inside a Run", "Every step the agent took, in full.");
  // Single big screenshot.
  shot(s, "ss-run", { x: 1.66, y: 2.0, w: 10.0, h: 4.6, label: "The plan, then every tool call and its result — beside the verdict" });
  // Presenter note.
  s.addNotes("The trust slide. CPU 23.2%, memory 86.3%, disk 59.6% — real readings from this laptop, not a mockup. If anyone asks whether the output is genuine, this is the answer.");
}

// SLIDE 11 - ARCHITECTURE: a 5-box request chain, a loop, and three stack columns.
/* ══════════════════════════ 11 — ARCHITECTURE ══════════════════════════ */
{
  const s = slide("Architecture", "How a request becomes a verified report.");

  // [title, sub] for Browser -> API -> Route -> Agent -> Tools.
  const chain = [
    ["Browser", "Next.js console"],
    ["API", "FastAPI"],
    ["Route", "LangGraph"],
    ["Agent", "LLM on Groq"],
    ["Tools", "Python on the host"],
  ];
  // Lay the five boxes out left to right with arrows.
  chain.forEach(([t, sub], i) => {
    const x = 0.62 + i * 2.45;
    node(s, { x, y: 2.16, w: 2.06, h: 1.14, title: t, sub, hue: HUES[i] });
    if (i < 4) arrow(s, { x: x + 2.12, y: 2.73, w: 0.28, color: HUES[i] });
  });

  // Manual line segments that draw the 'repeat' loop (down, across, down with arrowhead).
  s.addShape(pres.ShapeType.line, { x: 10.42, y: 3.44, w: 0, h: 0.36, line: { color: C.yellow, width: 1.5 } });
  s.addShape(pres.ShapeType.line, { x: 8.0, y: 3.8, w: 2.42, h: 0, line: { color: C.yellow, width: 1.5 } });
  s.addShape(pres.ShapeType.line, { x: 8.0, y: 3.44, w: 0, h: 0.36, line: { color: C.yellow, width: 1.5, endArrowType: "triangle" } });
  // Loop caption.
  s.addText("repeats until the agent has seen enough", { x: 7.4, y: 3.86, w: 3.9, h: 0.28, margin: 0, fontFace: F.mono, fontSize: 10, color: C.yellow, align: "center" });

  // Three technology cards: console / service / agents. HONEST NOTE: '33 tools', the model name and
  // 'temperature 0' are typed text - check the backend before quoting them.
  const cols = [
    ["Console", "Next.js 16 · React 19\nTailwind v4\nframer-motion"],
    ["Service", "FastAPI · Python\nSQLite\nlocal / SSH / agent daemon"],
    ["Agents", "LangGraph · LangChain\nGroq llama-3.3-70b\n33 tools, temperature 0"],
  ];
  // Draw each card with a title and a mono body.
  cols.forEach(([t, b], i) => {
    const x = 0.62 + i * 4.05;
    card(s, { x, y: 4.48, w: 3.72, h: 1.9, hue: HUES[i] });
    // Title larger than the body beneath it (was smaller — a review correction).
    s.addText(t, { x: x + 0.34, y: 4.72, w: 3.1, h: 0.3, margin: 0, fontFace: F.head, fontSize: 14, bold: true, color: C.white });
    s.addText(b, { x: x + 0.34, y: 5.16, w: 3.14, h: 1.06, margin: 0, fontFace: F.mono, fontSize: 11, color: C.grey, lineSpacing: 16 });
  });
}

// SLIDE 12 - COMPETITIVE LANDSCAPE: a table drawn from text boxes (not a real PowerPoint table)
// comparing tools, with the product row highlighted.
/* ══════════════════════════ 12 — COMPETITIVE LANDSCAPE ══════════════════════════ */
{
  const s = slide("Competitive Landscape", "Everyone else stops somewhere.");

  // Column headings (first is blank for the row labels).
  const heads = ["", "Needs an estate", "Diagnoses", "Acts on it", "Verifies"];
  // Rows: [name, needs an estate?, diagnoses?, acts?, verifies?]. HONEST NOTE: competitor
  // capabilities are the author's own summary, typed in - verify before presenting.
  const rows = [
    ["Monitoring — Datadog, Zabbix", "Yes", "No", "No", "No"],
    ["RMM — NinjaOne, Atera", "No", "Rules only", "Scripted", "No"],
    ["AI SRE — Cleric", "Yes", "Yes", "No, by design", "No"],
    ["AI SRE — Resolve.ai", "Yes", "Yes", "Yes", "Partial"],
    ["Open source — HolmesGPT", "Kubernetes", "Yes", "No", "No"],
    ["Aurora Ops", "No", "Yes", "Yes", "Yes"],
  ];
  // Fixed x position and width for each column (inches).
  const colX = [0.62, 3.94, 5.62, 7.0, 8.56];
  const colW = [3.24, 1.6, 1.3, 1.48, 1.08];

  // Draw the headings (skipped when blank).
  heads.forEach((h, i) => {
    if (!h) return;
    s.addText(h.toUpperCase(), { x: colX[i], y: 2.4, w: colW[i], h: 0.26, margin: 0, fontFace: F.mono, fontSize: 9, bold: true, color: C.muted, charSpacing: 1.2 });
  });
  // Draw each row; y steps 0.52 in down.
  rows.forEach((r, ri) => {
    const y = 2.78 + ri * 0.52;
    // `ours` = the last row (the product).
    const ours = ri === 5;
    // Highlight band behind the product's row.
    if (ours) s.addShape(pres.ShapeType.rect, { x: 0.5, y: y - 0.08, w: 9.26, h: 0.48, fill: { color: C.panel2 }, line: { width: 0 } });
    // One text box per cell.
    r.forEach((cell, ci) => {
      s.addText(cell, {
        x: colX[ci], y, w: colW[ci], h: 0.3, margin: 0,
        // Row label in body font, the rest in mono.
        fontFace: ci === 0 ? F.body : F.mono, fontSize: ci === 0 ? 11.5 : 10.5,
        bold: ours && ci === 0,
        // Colour: product row yellow; cells starting with 'No' dimmed (regex /^No/); others grey.
        color: ours ? (ci === 0 ? C.white : C.yellow) : (/^No/.test(cell) ? C.dim : C.grey),
      });
    });
  });

  // Right-hand card: 'where we win'.
  card(s, { x: 10.06, y: 2.3, w: 2.66, h: 4.06, accent: true });
  s.addText("WHERE WE WIN", { x: 10.4, y: 2.58, w: 2.1, h: 0.26, margin: 0, fontFace: F.mono, fontSize: 9.5, bold: true, color: C.yellow, charSpacing: 1.4 });
  // Three short points.
  const wins = [
    ["No estate needed", "They need Kubernetes or a full observability stack. We need a machine."],
    ["We close the loop", "Cleric is read-only by design — a safety feature, and a ceiling."],
    ["We check our work", "A supervisor states whether it is actually resolved."],
  ];
  // Draw each point (heading + body).
  wins.forEach(([t, b], i) => {
    const y = 3.02 + i * 1.08;
    s.addText(t, { x: 10.4, y, w: 2.14, h: 0.28, margin: 0, fontFace: F.head, fontSize: 12.5, bold: true, color: C.white });
    s.addText(b, { x: 10.4, y: y + 0.32, w: 2.1, h: 0.72, margin: 0, fontFace: F.body, fontSize: 10, color: C.grey, lineSpacing: 13.5 });
  });

  // Honesty footnote: cross-machine correlation is a roadmap item, not a current claim.
  s.addText("Said honestly: correlating findings across many machines is where the funded players are ahead. That is our roadmap, not our claim.", {
    x: 0.62, y: 6.5, w: 11.9, h: 0.32, margin: 0, fontFace: F.body, fontSize: 11, color: C.muted,
  });
  // Presenter note.
  s.addNotes("Do not oversell. The strong, true claim is the first column: everyone else needs an estate we do not. Cleric's own positioning — read-only by design — is the cleanest proof that closing the loop is genuinely differentiated.");
}

// SLIDE 13 - OUTCOMES & IMPACT: run counts, a manual-vs-automation comparison, and two bars. HONEST
// NOTE: '35 min', '10 sec', '30x' and '11 hrs saved' are the author's estimates, not measurements
// from the app.
/* ══════════════════════════ 13 — OUTCOMES & IMPACT ══════════════════════════ */
{
  const s = slide("Outcomes & Impact", "What automating judgement actually saves.");

  // Section label.
  s.addText("REAL RUNS ON THIS MACHINE", { x: 0.62, y: 2.02, w: 5, h: 0.26, margin: 0, fontFace: F.mono, fontSize: 9.5, bold: true, color: C.muted, charSpacing: 1.4 });
  // Counts, not times. The tool count and the number of stages are what a run actually does and
  // do not change; the wall-clock time swings run to run with model latency, so it is claimed as
  // "seconds" below rather than as a fragile decimal that reads differently every time.
  // [value, caption] for the three stats.
  const runs = [
    ["2 tools", "a targeted question"],
    ["7 tools", "a full health check"],
    ["4 stages", "diagnose, act and verify"],
  ];
  // Draw the three stats side by side.
  runs.forEach(([v, l], i) => stat(s, { x: 0.62 + i * 2.72, y: 2.4, w: 2.6, value: v, label: l, size: 28 }));
  s.addText("Every run finishes in seconds — the same checks by hand run to the half hour.", {
    x: 0.62, y: 3.76, w: 8.4, h: 0.28, margin: 0, fontFace: F.body, fontSize: 12.5, color: C.grey,
  });

  s.addText("WHAT THAT CHANGES", { x: 0.62, y: 4.12, w: 3.2, h: 0.26, margin: 0, fontFace: F.mono, fontSize: 9.5, bold: true, color: C.muted, charSpacing: 1.4 });

  // Two labelled columns, so the section reads as an explicit Manual → Automation comparison
  // rather than three loose before/after pairs. Grey heads the manual side, yellow the ours.
  // Column x positions and widths.
  const MANx = 4.06, MANw = 2.1, AUTx = 6.92, AUTw = 2.5;
  // Column heads with underline rules (grey for manual, yellow for automation).
  s.addText("MANUAL", { x: MANx, y: 4.12, w: MANw, h: 0.26, margin: 0, fontFace: F.mono, fontSize: 9.5, bold: true, color: C.grey, charSpacing: 1.6 });
  s.addShape(pres.ShapeType.line, { x: MANx, y: 4.42, w: MANw, h: 0, line: { color: C.line, width: 1 } });
  s.addText("AUTOMATION", { x: AUTx, y: 4.12, w: AUTw, h: 0.26, margin: 0, fontFace: F.mono, fontSize: 9.5, bold: true, color: C.yellow, charSpacing: 1.6 });
  s.addShape(pres.ShapeType.line, { x: AUTx, y: 4.42, w: AUTw, h: 0, line: { color: C.yellow, width: 1 } });

  // Rows of [what, manual value, automation value].
  const gains = [
    ["Time to a verified answer", "about 35 minutes", "≈ 10 seconds"],
    ["Checks per investigation", "whatever you recall", "up to 11, chosen live"],
    ["Record of what was done", "a ticket comment", "every tool call, logged"],
  ];
  // Draw each row: label, manual value, arrow, automation value.
  gains.forEach(([label, before, after], i) => {
    const y = 4.66 + i * 0.58;
    s.addText(label, { x: 0.62, y, w: 3.3, h: 0.3, margin: 0, fontFace: F.body, fontSize: 11.5, color: C.grey });
    s.addText(before, { x: MANx, y, w: MANw, h: 0.3, margin: 0, fontFace: F.mono, fontSize: 10.5, color: C.dim });
    s.addShape(pres.ShapeType.line, { x: 6.36, y: y + 0.14, w: 0.32, h: 0, line: { color: C.yellow, width: 1.25, endArrowType: "triangle" } });
    s.addText(after, { x: AUTx, y, w: AUTw, h: 0.3, margin: 0, fontFace: F.mono, fontSize: 10.5, color: C.yellow });
  });

  // Right card with the two bars.
  card(s, { x: 9.6, y: 1.96, w: 3.12, h: 4.46, accent: true });
  s.addText("TIME TO A VERIFIED ANSWER", { x: 9.94, y: 2.2, w: 2.6, h: 0.26, margin: 0, fontFace: F.mono, fontSize: 9, bold: true, color: C.muted, charSpacing: 1.2 });

  // Two colour-coded bars — a grey manual bar over a yellow automation bar. Deliberately not
  // to scale: manual minutes against automation seconds is 30× and more, so a proportional
  // automation bar is an invisible sliver (the earlier version's "nub"). The colour carries the
  // manual-vs-ours read; the words carry the size of the gap. The exact seconds swing run to run
  // with model latency, so the honest label is "Seconds", not a decimal that changes each time.
  // Bar geometry.
  const bx = 9.86, bw = 2.6, barH = 0.5;
  // Manual bar: label, grey bar, value text on top.
  s.addText("MANUAL", { x: bx, y: 2.56, w: 2.2, h: 0.24, margin: 0, fontFace: F.mono, fontSize: 9, bold: true, color: C.muted, charSpacing: 1.6 });
  s.addShape(pres.ShapeType.rect, { x: bx, y: 2.82, w: bw, h: barH, fill: { color: C.line }, line: { width: 0 } });
  s.addText("~35 min", { x: bx + 0.2, y: 2.82, w: bw - 0.4, h: barH, margin: 0, fontFace: F.head, fontSize: 18, bold: true, color: C.white, valign: "middle" });

  // Automation bar: label, yellow bar, value text and the '30x+ faster' badge.
  s.addText("AUTOMATION", { x: bx, y: 3.56, w: 2.2, h: 0.24, margin: 0, fontFace: F.mono, fontSize: 9, bold: true, color: C.yellow, charSpacing: 1.6 });
  s.addShape(pres.ShapeType.rect, { x: bx, y: 3.82, w: bw, h: barH, fill: { color: C.yellow }, line: { width: 0 } });
  s.addText("≈ 10 sec", { x: bx + 0.2, y: 3.82, w: 1.25, h: barH, margin: 0, fontFace: F.head, fontSize: 18, bold: true, color: C.bg, valign: "middle" });
  s.addText("30×+ faster", { x: bx + 1.46, y: 3.82, w: bw - 1.64, h: barH, margin: 0, fontFace: F.mono, fontSize: 10, bold: true, color: C.bg, align: "right", valign: "middle" });

  // Divider, then the weekly-time-saved stat. HONEST NOTE: 20 investigations x ~35 min is about
  // 11.7 hours by hand; the slide rounds down to '~11 hrs'. Typed text, not computed.
  s.addShape(pres.ShapeType.line, { x: 9.94, y: 4.68, w: 2.44, h: 0, line: { color: C.line, width: 1 } });
  stat(s, { x: 9.94, y: 4.84, w: 2.5, value: "~11 hrs", label: "saved per week at 20\nroutine investigations", size: 28 });
  // Presenter note: run times vary, so claim 'seconds'.
  s.addNotes("Honesty for questions: run times are real but vary run to run with model latency — every run I measured finished in seconds, so I claim 'seconds', not a fixed number. The ~35-minute manual baseline and the 20 investigations/week are estimates the ~11 hrs scales from; offer to recompute with their own numbers.");
}

// SLIDE 14 - THE ROAD AHEAD: a three-step timeline (near-term, mid-term, horizon) with a yellow
// rail and icon nodes.
/* ══════════════════════════ 14 — THE ROAD AHEAD ══════════════════════════
 * A three-phase forward roadmap, drawn as a timeline: an icon node per milestone, connected by
 * a yellow rail, with a phase tag, a title, and a line of detail beneath each. No "today"
 * column, no closing bookend, no links — the future is the whole slide. */
{
  const s = slide("The Road Ahead", "Three moves from a working tool to a platform.");

  // CY = y of the rail and of the icon centres.
  const CY = 3.62;                 // the rail, and the centre of every icon node
  // R = radius of each icon node.
  const R = 0.46;                  // icon-node radius
  // Centre x of each of the three nodes.
  const cols = [2.64, 6.665, 10.69];

  // The rail — drawn in the gaps between nodes so it never crosses an icon.
  for (let i = 0; i < cols.length - 1; i++) {
    s.addShape(pres.ShapeType.line, { x: cols[i] + R + 0.06, y: CY, w: cols[i + 1] - cols[i] - 2 * R - 0.12, h: 0, line: { color: C.yellow, width: 1.75 } });
  }

  // [icon, phase tag, title, body] per milestone (fleet correlation, real log platforms, wider safe
  // action).
  const milestones = [
    ["network", "Near-term", "Fleet-wide correlation",
      "See that a failure on one machine caused a failure on another. The transport layer is already built for it."],
    ["layers", "Mid-term", "Real log platforms",
      "Read straight from Splunk, Loki and CloudWatch — swap the file reader for a platform client, no agent change."],
    ["expand", "Horizon", "Wider safe action",
      "Extend autonomous remediation beyond backup and recovery, one reversible action at a time."],
  ];

  // Draw each milestone.
  milestones.forEach(([ic, phase, title, body], i) => {
    const cx = cols[i];
    // A filled charcoal disc under the ring so the rail cannot show through the node's centre.
    s.addShape(pres.ShapeType.ellipse, { x: cx - R, y: CY - R, w: 2 * R, h: 2 * R, fill: { color: C.bg }, line: { width: 0 } });
    // The icon.
    icon(s, ic, cx, CY, R);

    // Phase tag, title and body stacked under the node.
    s.addText(phase.toUpperCase(), { x: cx - 1.9, y: CY + R + 0.24, w: 3.8, h: 0.26, margin: 0, fontFace: F.mono, fontSize: 10.5, bold: true, color: C.yellow, charSpacing: 2, align: "center" });
    s.addText(title, { x: cx - 1.9, y: CY + R + 0.56, w: 3.8, h: 0.4, margin: 0, fontFace: F.head, fontSize: 18, bold: true, color: C.white, align: "center" });
    s.addText(body, { x: cx - 1.78, y: CY + R + 1.06, w: 3.56, h: 1.1, margin: 0, fontFace: F.body, fontSize: 11.5, color: C.grey, lineSpacing: 16, align: "center" });
  });
}

// SLIDE 15 - THANK YOU: mirrors the title slide (beam over large type, centred, no page number).
/* ══════════════════════════ 15 — THANK YOU ══════════════════════════
 * The finale, and a deliberate rhyme with the title: both the opening and the close sit on the
 * beam above large type, and both are centred with no eyebrow and no page number — so the deck
 * is bookended by the same quiet composition. The beam device carries the whole meaning: input
 * on the left, the inflection, the output on the right — the argument the deck just made,
 * standing wordlessly behind "Thank you". */
{
  const s = pres.addSlide();
  s.background = { color: C.bg };
  eyMark(s);

  // MID = the horizontal centre of the 13.333 in wide slide.
  const MID = 6.665;               // horizontal centre of the wide layout
  const bw = 3.7;
  // Beam centred on the slide.
  beam(s, { x: MID - bw / 2, y: 2.24, w: bw, scale: 1.55 });

  // 'Thank you.' at 66 pt, centred by spanning the full width (x 0, w 13.333) with align: 'center'.
  s.addText("Thank you.", {
    x: 0, y: 2.72, w: 13.333, h: 1.2, margin: 0, align: "center",
    fontFace: F.head, fontSize: 66, bold: true, color: C.white,
  });

  // The one line to personalise. A warm, true default for an internship close — swap it for
  // your own words.
  s.addText("For an extraordinary chapter with the EY team.", {
    x: 0, y: 4.04, w: 13.333, h: 0.5, margin: 0, align: "center",
    fontFace: F.head, fontSize: 21, color: C.yellow,
  });

  // Divider, name and product line.
  s.addShape(pres.ShapeType.line, { x: MID - 1.35, y: 5.12, w: 2.7, h: 0, line: { color: C.line, width: 1 } });

  s.addText("Gourav Kumar Bathwal", {
    x: 0, y: 5.3, w: 13.333, h: 0.34, margin: 0, align: "center",
    fontFace: F.head, fontSize: 15, bold: true, color: C.white,
  });
  s.addText("Aurora Ops  ·  Agentic IT Operations", {
    x: 0, y: 5.72, w: 13.333, h: 0.3, margin: 0, align: "center",
    fontFace: F.mono, fontSize: 11.5, color: C.muted, charSpacing: 1,
  });
}

/* A deck open in PowerPoint cannot be replaced — the write fails with EBUSY, which used to kill
   the build and leave the old file in place, so a later "clean" check would be reporting on a
   stale deck. Walk the candidates until one is writable rather than failing on the first. */
// Candidate file names in order: the CLI argument (process.argv[2]) or the default, then
// .new/.v2/.v3 variants.
const CANDIDATES = [
  process.argv[2] ?? "Aurora-Ops-Overview.pptx",
  "Aurora-Ops-Overview.new.pptx",
  "Aurora-Ops-Overview.v2.pptx",
  "Aurora-Ops-Overview.v3.pptx",
];
// `written` holds the name that finally worked.
let written = null;
// Try each name in turn. `await` at the top level works because this is an ES module (.mjs).
for (const name of CANDIDATES) {
  try {
    // pres.writeFile builds the zip and saves it next to this script.
    await pres.writeFile({ fileName: resolve(HERE, name) });
    written = name;
    break;
  // Only EBUSY (file open in PowerPoint) is tolerated; any other error is re-thrown.
  } catch (err) {
    if (err?.code !== "EBUSY") throw err;
  }
}
// Every candidate was locked: print an instruction and exit with code 1.
if (!written) {
  console.error("Every candidate filename is open in PowerPoint. Close the decks and re-run.");
  process.exit(1);
}
// Report which file was written.
console.log("wrote", written);
// If we had to use a fallback name, tell the user which file is the up-to-date one.
if (written !== CANDIDATES[0]) {
  console.log(`  (${CANDIDATES[0]} is open in PowerPoint — close it and re-run to swap in.)`);
}
