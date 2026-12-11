import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { HandSelection } from "./hand-selection.mjs";

function hand(x, y = .5) {
  const points = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  points[0] = { x, y: y + .05, z: 0 };
  points[9] = { x, y: y - .05, z: 0 };
  return points;
}

const rect = { left: 10, top: 20, width: 200, height: 150 };
const tapX = x => rect.left + rect.width - ((rect.width - 1600 * (150 / 900)) / 2 + x * 1600 * (150 / 900));
const tapY = rect.top + rect.height / 2;

test("selects one initial hand and follows it when detection order changes", () => {
  const selection = new HandSelection();
  const child = hand(.3), adult = hand(.7);
  assert.equal(selection.update([]), null);
  assert.equal(selection.update([child]), child);
  const movedChild = hand(.31);
  assert.equal(selection.update([adult, movedChild]), movedChild);
  assert.equal(selection.update([movedChild, adult]), movedChild);
});

test("waits for a tap when several hands are initially visible and allows switching", () => {
  const selection = new HandSelection();
  const child = hand(.3), adult = hand(.7);
  assert.equal(selection.update([child, adult]), null);
  assert.equal(selection.selectAt(tapX(.3), tapY, rect, 1600, 900), true);
  assert.equal(selection.update([adult, child]), child);
  assert.equal(selection.selectAt(tapX(.7), tapY, rect, 1600, 900), true);
  assert.equal(selection.update([child, adult]), adult);
  assert.equal(selection.selectAt(rect.left + 100, rect.top + 5, rect, 1600, 900), false);
  assert.equal(selection.selected, adult);
});

test("requires reselection after the tracked hand disappears", () => {
  const selection = new HandSelection();
  const child = hand(.3), adult = hand(.7);
  selection.update([child]);
  assert.equal(selection.update([adult]), null);
  assert.equal(selection.state, "lost");
  assert.equal(selection.update([child, adult]), null);
  assert.equal(selection.selectAt(tapX(.3), tapY, rect, 1600, 900), true);
  assert.equal(selection.update([adult, child]), child);
  assert.equal(selection.update([]), null);
  assert.equal(selection.update([child]), null);
});

test("does not guess between overlapping hands or ambiguous taps", () => {
  const selection = new HandSelection();
  const child = hand(.3), other = hand(.3);
  selection.update([child]);
  assert.equal(selection.update([child, other]), null);
  assert.equal(selection.state, "lost");
  assert.equal(selection.selectAt(tapX(.3), tapY, rect, 1600, 900), false);
});

test("treats overlapping hands of different sizes as uncertain", () => {
  const selection = new HandSelection();
  const child = hand(.3), adult = hand(.32);
  adult[0].y += .1;
  adult[9].y -= .1;
  selection.update([child]);
  assert.equal(selection.update([child, adult]), null);
  assert.equal(selection.state, "lost");
});

test("selects correctly with vertical preview cropping", () => {
  const selection = new HandSelection();
  const child = hand(.2), adult = hand(.8);
  selection.update([child, adult]);
  assert.equal(selection.selectAt(rect.left + 160, tapY, rect, 640, 1280), true);
  assert.equal(selection.selected, child);
});

function page(filename) {
  const elements = new Map();
  const context = { clearRect() {}, beginPath() {}, arc() {}, fill() {} };
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      style: { setProperty() {} }, textContent: "", className: "",
      getContext: () => context, getBoundingClientRect: () => rect,
      addEventListener(type, fn) { this[type] = fn; },
      setAttribute() {}, appendChild() {}, remove() {}
    });
    return elements.get(id);
  };
  const video = element("v");
  Object.assign(video, { videoWidth: 1600, videoHeight: 900, readyState: 2, currentTime: 0 });
  let now = 1000;
  const detection = { hands: [] };
  const sandbox = {
    HandSelection, detection, document: { getElementById: element, createElement: element, body: element("body") },
    performance: { now: () => now }, requestAnimationFrame() {}, setTimeout() {}
  };
  const html = readFileSync(new URL(filename, import.meta.url), "utf8");
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
    .replace(/^import .*;$/gm, "")
    .replace(/init\(\);\s*$/, "landmarker = { detectForVideo: () => ({ landmarks: detection.hands }) }; globalThis.runFrame = loop;");
  runInNewContext(script, sandbox);
  return {
    element,
    frame(hands) { detection.hands = hands; video.currentTime++; now += 100; sandbox.runFrame(); },
    tap(x) { element("c").click({ clientX: tapX(x), clientY: tapY }); }
  };
}

test("counting page switches the hand used for the displayed count", () => {
  const app = page("./fingers.html");
  const child = hand(.3), adult = hand(.7);
  adult[8] = { x: .7, y: .2, z: 0 };
  for (let i = 0; i < 5; i++) app.frame([child]);
  assert.equal(app.element("digit").textContent, 0);
  app.frame([adult, child]);
  app.tap(.7);
  assert.equal(app.element("digit").textContent, "?");
  for (let i = 0; i < 5; i++) app.frame([child, adult]);
  assert.equal(app.element("digit").textContent, 1);
  app.frame([]);
  assert.match(app.element("hint").textContent, /Hand lost/);
});

test("bulb page uses the selected hand instead of detection order", () => {
  const app = page("./bulb.html");
  const child = hand(.3), adult = hand(.7);
  for (const tip of [8, 12, 16, 20]) adult[tip] = { x: .7, y: .2, z: 0 };
  app.frame([child]);
  app.frame([adult, child]);
  assert.equal(app.element("pct").textContent, "0%");
  app.tap(.7);
  app.frame([child, adult]);
  assert.ok(parseInt(app.element("pct").textContent) > 0);
  const level = app.element("pct").textContent;
  app.frame([child]);
  assert.equal(app.element("pct").textContent, level);
  assert.match(app.element("hint").textContent, /Hand lost/);
});
