// Harness tests for the Lesson 2 cleanup. Run: node --test visualizer.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");
const HTML = read("index.html");
const CSS = read("style.css");
const JS = read("script.js");

function createHarness() {
  const listeners = {};
  const revoked = [];
  const frames = [];
  const drawings = [];
  let audioContexts = 0;
  let playCalls = 0;

  function element(extra = {}) {
    const el = {
      listeners: {},
      hidden: false,
      classes: new Set(),
      ...extra,
    };
    el.classList = {
      toggle(name, on) { on ? el.classes.add(name) : el.classes.delete(name); },
      add(name) { el.classes.add(name); },
      remove(name) { el.classes.delete(name); },
    };
    el.addEventListener = (type, fn) => { (el.listeners[type] ||= []).push(fn); };
    el.removeEventListener = (type, fn) => {
      el.listeners[type] = (el.listeners[type] || []).filter((f) => f !== fn);
    };
    el.click = () => (el.listeners.click || []).forEach((fn) => fn({ preventDefault() {} }));
    return el;
  }

  const elements = {
    file: element({ files: [] }),
    audio: element({
      src: "",
      currentTime: 0,
      play() { playCalls++; return Promise.resolve(); },
    }),
    trackTitle: element({ textContent: "" }),
    selectorTitle: element({ textContent: "" }),
    artTitle: element({ textContent: "" }),
    gaugePanel: element(),
    cover: element({ removeAttribute(name) { this.src = undefined; }, src: "" }),
    prev: element(),
    next: element(),
    stage: element(),
    spectrum: element({
      width: 480,
      height: 100,
      getContext: () => ({
        clearRect: () => drawings.push("clearRect"),
        fillRect: () => drawings.push("fillRect"),
        set fillStyle(v) { drawings.push("fillStyle:" + v); },
      }),
    }),
  };

  class FakeAnalyser {
    constructor() { this.fftSize = 2048; this.smoothingTimeConstant = 0.8; }
    get frequencyBinCount() { return this.fftSize / 2; }
    connect() {}
    getByteFrequencyData(arr) { arr.fill(180); }
  }
  class FakeAudioContext {
    constructor() { audioContexts++; this.state = "suspended"; }
    createMediaElementSource() { return { connect() {} }; }
    createAnalyser() { return new FakeAnalyser(); }
    resume() { this.state = "running"; return Promise.resolve(); }
  }

  const document = {
    listeners,
    getElementById: (id) => elements[id] ?? null,
    querySelector: (sel) => (sel === ".stage" ? elements.stage : null),
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) {
      listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
    },
  };
  const window = element();
  const sandbox = {
    document,
    window,
    AudioContext: FakeAudioContext,
    URL: {
      createObjectURL: () => `blob:track-${audioContexts + 1}`,
      revokeObjectURL: (url) => revoked.push(url),
    },
    requestAnimationFrame: (fn) => frames.push(fn),
    console,
    Math,
    Uint8Array,
  };

  new Function(...Object.keys(sandbox), JS)(...Object.values(sandbox));
  return {
    elements, document, window, revoked, frames, drawings,
    get audioContexts() { return audioContexts; },
    get playCalls() { return playCalls; },
  };
}

test("score panel is gone and gauge can be hidden", () => {
  assert.doesNotMatch(HTML, /id="score"|area-score|"score"/);
  assert.doesNotMatch(CSS, /area-score|"score"/);
  assert.match(HTML, /id="gaugePanel"/);
  assert.match(CSS, /"vector\s+vector"/);
});

test("selector shows < (song name) > aligned between the buttons", () => {
  assert.match(HTML, /<button[^>]*id="prev"[^>]*>&lt;<\/button>\s*<span id="selectorTitle">/);
  assert.match(HTML, /<span id="selectorTitle">[^<]*<\/span>\s*<button[^>]*id="next"/);
  assert.match(CSS, /\.selector\s*\{[^}]*align-items:\s*center/);
  assert.match(CSS, /#selectorTitle\s*\{/);
});

test("page preselects Tek It without autoplaying, gauge visible", () => {
  const h = createHarness();
  assert.equal(h.elements.audio.src, "tekit.mp3");
  assert.equal(h.elements.trackTitle.textContent, "Tek It");
  assert.equal(h.elements.selectorTitle.textContent, "Tek It");
  assert.equal(h.elements.cover.src, "tekit.jpg");
  assert.equal(h.elements.gaugePanel.hidden, false);
  assert.equal(h.playCalls, 0, "must not call play() on page load");
});

test("arrow clicks switch tracks and update both titles", () => {
  const h = createHarness();
  h.elements.next.click();
  assert.equal(h.elements.audio.src, "origami.mp3");
  assert.equal(h.elements.trackTitle.textContent, "Origami");
  assert.equal(h.elements.selectorTitle.textContent, "Origami");
  assert.equal(h.elements.cover.src, "origami.jpg");
  assert.equal(h.playCalls, 1);
  assert.equal(h.elements.gaugePanel.hidden, false);
});

test("upload hides gauge, clears cover, and updates the selector title", () => {
  const h = createHarness();
  h.elements.file.files = [{ name: "custom_song.mp3" }];
  h.elements.file.onchange();
  assert.equal(h.elements.gaugePanel.hidden, true);
  assert.equal(h.elements.cover.src, undefined);
  assert.equal(h.elements.trackTitle.textContent, "CUSTOM SONG");
  assert.equal(h.elements.selectorTitle.textContent, "CUSTOM SONG");
  assert.equal(h.elements.stage.classes.has("no-gauge"), true);
  assert.equal(h.elements.file.value, "");

  // Switching back to a built-in track revokes the uploaded blob URL
  h.elements.next.click();
  assert.equal(h.elements.stage.classes.has("no-gauge"), false);
  assert.equal(h.elements.gaugePanel.hidden, false);
  assert.equal(h.revoked.length, 1);
});

test("first interaction starts playback without a keydown shortcut", async () => {
  const h = createHarness();
  assert.equal((h.window.listeners.keydown || []).length, 0);
  const fn = h.document.listeners.click[0];
  fn({ target: { closest: () => null } });
  assert.equal(h.playCalls, 1);
  await Promise.resolve(); // let play()'s promise resolve and disarm
  assert.equal(h.document.listeners.click.length, 0, "listener removed after first interaction");
});

test("transport clicks or any play event disarm the first-interaction listener", () => {
  const h = createHarness();
  const fn = h.document.listeners.click[0];
  fn({ target: { closest: (sel) => (sel === ".transport" ? {} : null) } });
  assert.equal(h.playCalls, 0);
  assert.equal(h.document.listeners.click.length, 0, "transport click disarms listener");

  const h2 = createHarness();
  (h2.elements.audio.listeners.play || []).forEach((cb) => cb());
  assert.equal(h2.document.listeners.click.length, 0, "play event disarms listener");
  const before = h2.playCalls;
  h2.document.listeners.click = []; // ensure nothing left to call
  assert.equal(before, 0);
});

test("long upload names are ellipsized and mobile no-gauge layout is single-column", () => {
  assert.match(CSS, /#selectorTitle\s*\{[^}]*text-overflow:\s*ellipsis/);
  const media = CSS.slice(CSS.indexOf("@media (max-width: 760px)"));
  assert.match(media, /\.stage\.no-gauge\s*\{[^}]*"art"[\s\S]*?"wave"/);
});

test("audio.onplay initializes one AudioContext and draws spectrum bars", () => {
  const h = createHarness();
  h.elements.audio.onplay();
  h.elements.audio.onplay();
  assert.equal(h.audioContexts, 1);
  h.frames.shift()();
  assert.ok(h.drawings.includes("fillRect"));
});
