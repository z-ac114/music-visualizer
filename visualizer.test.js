// Harness tests for the split visualizer. Run: node --test visualizer.test.js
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
  let audioContexts = 0;
  const drawings = [];

  function element(extra = {}) {
    const el = {
      listeners: {},
      addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
      click() { (this.listeners.click || []).forEach((fn) => fn({ preventDefault() {} })); },
      ...extra,
    };
    return el;
  }

  const elements = {
    file: element({ files: [] }),
    audio: element({ src: "", currentTime: 0, paused: true, play() { return Promise.resolve(); } }),
    trackTitle: element({ textContent: "NO TRACK LOADED" }),
    prev: element(),
    next: element(),
    canvas: element({
      width: 800,
      height: 300,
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

  const window = element();
  const sandbox = {
    document: {
      getElementById: (id) => elements[id] ?? null,
      querySelectorAll: () => [],
    },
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
  return { elements, window, revoked, frames, drawings, get audioContexts() { return audioContexts; } };
}

test("files are split cleanly with no inline style or script", () => {
  assert.match(HTML, /<link rel="stylesheet" href="style\.css">/);
  assert.match(HTML, /<script src="script\.js"><\/script>/);
  assert.doesNotMatch(HTML, /<style[\s>]/);
  assert.doesNotMatch(HTML, /<script>/);
  assert.match(CSS, /#ffb2b2bd/);
  assert.match(CSS, /#03497b/);
});

test("no keyboard selection listener is registered", () => {
  const h = createHarness();
  assert.equal((h.window.listeners.keydown || []).length, 0);
  assert.doesNotMatch(JS, /keydown/i);
  assert.doesNotMatch(JS, /ArrowLeft|ArrowRight/);
});

test("arrow buttons load the default track and wrap around", () => {
  const h = createHarness();
  h.elements.next.click();
  assert.equal(h.elements.audio.src, "origami.mp3");
  assert.equal(h.elements.trackTitle.textContent, "Origami");
  h.elements.prev.click();
  assert.equal(h.elements.audio.src, "origami.mp3"); // 1 track wraps to itself

  h.elements.audio.onplay();
  assert.equal(h.audioContexts, 1);
  h.frames.shift()();
  assert.ok(h.drawings.includes("fillRect"), "visualizer drew bars");
});

test("uploading a file updates the title, clears the current track, and revokes old blob", () => {
  const h = createHarness();
  h.elements.file.files = [{ name: "my_song.mp3" }];
  h.elements.file.onchange();
  assert.match(h.elements.audio.src, /^blob:/);
  assert.equal(h.elements.trackTitle.textContent, "MY SONG");

  h.elements.file.files = [{ name: "second.mp3" }];
  h.elements.file.onchange();
  assert.deepEqual(h.revoked, ["blob:track-1"]);
});

test("selector markup wraps the arrows and title", () => {
  assert.match(HTML, /<div class="selector">[\s\S]*id="prev"[\s\S]*id="trackTitle"[\s\S]*id="next"[\s\S]*<\/div>/);
});
