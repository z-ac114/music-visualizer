const file = document.getElementById("file");
const audio = document.getElementById("audio");
const canvas = document.getElementById("spectrum");
const ctx = canvas.getContext("2d");
const titleEl = document.getElementById("trackTitle");
const selectorTitle = document.getElementById("selectorTitle");
const gaugePanel = document.getElementById("gaugePanel");
const stage = document.querySelector(".stage");
const cover = document.getElementById("cover");
const gaugeCanvas = document.getElementById("gauge");
const g = gaugeCanvas.getContext("2d");
const waveCanvas = document.getElementById("waveform");
const waveCtx = waveCanvas.getContext("2d");
const loudCanvas = document.getElementById("loudness");
const loudCtx = loudCanvas.getContext("2d");
const scopeCanvas = document.getElementById("scope");
const scopeCtx = scopeCanvas.getContext("2d");

const HISTORY = 64;
const loudHistory = new Float32Array(HISTORY);

const tracks = [
    { src: "tekit.mp3",   title: "Tek It",  cover: "tekit.jpg",   bpm: 147, beatsPerBar: 4, beatUnit: 4 },
    { src: "origami.mp3", title: "Origami", cover: "origami.jpg", bpm: 130, beatsPerBar: 4, beatUnit: 4, offset: 14.769},
    { src: "hotelroom.mp3", title: "Hotel Room", cover: "hotelroom.jpg", bpm: 164, beatsPerBar: 4, beatUnit: 4, offset: 1.684},
    { src: "notion.mp3", title: "Notion", cover: "notion.jpg", bpm: 160, beatsPerBar: 4, beatUnit: 4, offset: 12.608},
];

let currentTrack = null;
let currentIndex = -1;

function setCover(src) {
    if (src) {
        cover.src = src;
    } else {
        cover.removeAttribute("src");
    }
}

cover.onerror = () => cover.removeAttribute("src");

function updateUI(title, track) {
    titleEl.textContent = title;
    selectorTitle.textContent = title;
    setCover(track ? track.cover : null);
    gaugePanel.hidden = !track;
    stage.classList.toggle("no-gauge", !track);
}

function loadTrack(index, autoplay = true) {
    const track = tracks[index];
    if (!track) return;

    const oldSrc = audio.src;
    audio.src = track.src;
    if (oldSrc.startsWith("blob:")) URL.revokeObjectURL(oldSrc);

    currentTrack = track;
    currentIndex = index;
    updateUI(track.title, track);

    if (autoplay) {
        audio.play().catch((err) => console.warn("Playback blocked:", err));
    }
}

function selectTrack(delta) {
    if (!tracks.length) return;

    const n = tracks.length;
    const base = currentIndex < 0 ? (delta > 0 ? -1 : 0) : currentIndex;
    const next = ((base + delta) % n + n) % n;

    loadTrack(next);
}

document.getElementById("prev").addEventListener("click", () => selectTrack(-1));
document.getElementById("next").addEventListener("click", () => selectTrack(1));

file.onchange = () => {
    if (!file.files.length) return;

    const oldSrc = audio.src;
    audio.src = URL.createObjectURL(file.files[0]);
    if (oldSrc.startsWith("blob:")) URL.revokeObjectURL(oldSrc);

    currentTrack = null;
    currentIndex = -1;
    const name = file.files[0].name
        .replace(/\.[^.]+$/, "")
        .replace(/_/g, " ")
        .toUpperCase();
    updateUI(name, null);
    file.value = "";
    audio.play().catch(() => {});
};

let audioCtx;
let analyzer;
let time;
let data;
const BARS = 32;
const smooth = new Float32Array(BARS);
const peaks = new Float32Array(BARS);

audio.onplay = () => {
    if (!audioCtx) {
        audioCtx = new AudioContext();
        const source = audioCtx.createMediaElementSource(audio);
        analyzer = audioCtx.createAnalyser();
        source.connect(analyzer);
        analyzer.connect(audioCtx.destination);
        analyzer.fftSize = 256;
        data = new Uint8Array(analyzer.frequencyBinCount);
        time = new Uint8Array(analyzer.fftSize);
        draw();
    }
    audioCtx.resume();

    function draw() {
        analyzer.getByteFrequencyData(data);
        analyzer.getByteTimeDomainData(time);
        const W = canvas.width, H = canvas.height;
        ctx.clearRect(0, 0, W, H);

        ctx.strokeStyle = "rgba(0, 0, 0, 0.14)";
        ctx.lineWidth = 1.5;
        for (let y = H / 4; y < H; y += H / 4) {
            ctx.beginPath();
            ctx.moveTo(0, y + 0.5);
            ctx.lineTo(W, y + 0.5);
            ctx.stroke();
        }
        for (let x = W / 4; x < W; x += W / 4) {
            ctx.beginPath();
            ctx.moveTo(x + 0.5, 0);
            ctx.lineTo(x + 0.5, H);
            ctx.stroke();
        }

        const slot = W / BARS;
        const barW = slot * 0.75;
        const usable = H - 12;

        for (let i = 0; i < BARS; i++) {
            const start = Math.floor(i * data.length / BARS);
            const end = Math.floor((i + 1) * data.length / BARS);
            let sum = 0;
            for (let j = start; j < end; j++) sum += data[j];
            const v = (sum / (end - start)) / 255;

            smooth[i] += (v - smooth[i]) * 0.35;
            peaks[i] = Math.max(smooth[i], peaks[i] - 0.012);

            const h = smooth[i] * usable;
            const x = i * slot + (slot - barW) / 2;

            ctx.fillStyle = "#ff90c0e2";
            ctx.fillRect(x, H - h, barW, h);
        }

        const curve = new Float32Array(BARS);
        for (let i = 0; i < BARS; i++) {
            const a = peaks[Math.max(0, i - 1)];
            const b = peaks[i];
            const c = peaks[Math.min(BARS - 1, i + 1)];
            curve[i] = (a + 2 * b + c) / 4;
        }
        ctx.fillStyle = "#3b82c4";
        for (let i = 0; i < BARS; i++) {
            const x = i * slot + (slot - barW) / 2;
            ctx.fillRect(x + barW / 2 - 1, H - curve[i] * usable - 6, 2, 2);
        }

        if (currentTrack) {
            drawGauge();
        }
        drawWaveform();
        drawLoudness();
        drawScope();
        requestAnimationFrame(draw);
    }
};

function drawGauge() {
    const W = gaugeCanvas.width, H = gaugeCanvas.height;
    const cx = W / 2, cy = H / 2;
    const r = Math.min(W, H) * 0.4;
    const start = -Math.PI / 2;
    const SWEEP = Math.PI * 2;

    g.clearRect(0, 0, W, H);
    const offset = currentTrack.offset || 0;
    const elapsed = Math.max(0, audio.currentTime - offset);
    const beats = elapsed * (currentTrack.bpm / 60);
    const bar = Math.floor(beats / currentTrack.beatsPerBar) + 1;
    const phase = (beats % currentTrack.beatsPerBar) / currentTrack.beatsPerBar;
    const synced = audio.currentTime >= offset;
    g.globalAlpha = synced ? 1 : 0.35;
    if (offset) {
        offsetNote.textContent = synced
            ? "BACK ON TRACK"
            : `SYNCING · DOWNBEAT IN ${(offset - audio.currentTime).toFixed(1)}S`;
    }

    g.strokeStyle = "#c9c7c0";
    g.lineWidth = 1.5;
    g.setLineDash([3, 4]);
    g.beginPath(); g.arc(cx, cy, r, 0, SWEEP); g.stroke();
    g.setLineDash([]);
    g.beginPath(); g.arc(cx, cy, r - 18, 0, SWEEP); g.stroke();

    g.strokeStyle = "#3b82c4";
    g.lineWidth = 3.5;
    g.beginPath();
    g.arc(cx, cy, r - 9, start, start + SWEEP * Math.max(0.03, phase));
    g.stroke();

    const beatIndex = Math.floor(beats % currentTrack.beatsPerBar);
    for (let i = 0; i < currentTrack.beatsPerBar; i++) {
        const a = start + (i / currentTrack.beatsPerBar) * SWEEP;
        const inner = i === beatIndex ? r - 26 : r - 20;
        g.strokeStyle = i === beatIndex ? "#03497b" : "#c9c7c0";
        g.lineWidth = i === beatIndex ? 2.5 : 1.5;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        g.lineTo(cx + Math.cos(a) * (r - 11), cy + Math.sin(a) * (r - 11));
        g.stroke();
    }

    const angle = start + phase * SWEEP;
    g.strokeStyle = "#1b1b1b";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(angle) * (r * 0.35), cy + Math.sin(angle) * (r * 0.35));
    g.lineTo(cx + Math.cos(angle) * (r - 4), cy + Math.sin(angle) * (r - 4));
    g.stroke();

    g.fillStyle = "#1b1b1b";
    g.font = "bold 28px 'Courier New', monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(synced ? String(bar) : (offset - audio.currentTime).toFixed(1), cx, cy + 1);
    g.globalAlpha = 1;
}

function drawWaveform() {
    const W = waveCanvas.width, H = waveCanvas.height;
    waveCtx.clearRect(0, 0, W, H);

    waveCtx.strokeStyle = "rgba(0,0,0,.14)";
    waveCtx.lineWidth = 1;
    waveCtx.beginPath();
    waveCtx.moveTo(0, H - 2.5);
    waveCtx.lineTo(W, H - 2.5);
    waveCtx.stroke();

    const env = new Float32Array(W);

    waveCtx.fillStyle = "rgba(0,0,0,.4)";
    for (let x = 0; x < W; x++) {
        const idx = Math.min(time.length - 1, Math.floor(x * (time.length - 1) / (W - 1)));
        const v = Math.abs((time[idx] - 128) / 128);
        const h = v * (H - 6);
        waveCtx.fillRect(x, H - 2 - h, 1, h);
        env[x] = h;
    }

    waveCtx.strokeStyle = "#3b82c4";
    waveCtx.lineWidth = 2;
    waveCtx.beginPath();
    for (let x = 0; x < W; x++) {
        let sum = 0, count = 0;
        for (let k = Math.max(0, x - 6); k <= Math.min(W - 1, x + 6); k++) {
            sum += env[k]; count++;
        }
        const y = H - 2 - (sum / count);
        x === 0 ? waveCtx.moveTo(x, y) : waveCtx.lineTo(x, y);
    }
    waveCtx.stroke();
}

function pushHistory(arr, value) {
    arr.copyWithin(0, 1);
    arr[arr.length - 1] = value;
}

function drawLoudness() {
    const W = loudCanvas.width, H = loudCanvas.height;
    loudCtx.clearRect(0, 0, W, H);

    let sum = 0;
    for (let i = 0; i < time.length; i++) {
        const v = (time[i] - 128) / 128;
        sum += v * v;
    }
    const rms = Math.min(1, Math.sqrt(sum / time.length) * 2.2);
    pushHistory(loudHistory, rms);

    const slot = W / HISTORY;
    loudCtx.fillStyle = "rgba(0,0,0,.3)";
    for (let i = 0; i < HISTORY; i++) {
        const h = loudHistory[i] * (H - 6);
        loudCtx.fillRect(i * slot, H - h, Math.max(1, slot - 1), h);
    }

    loudCtx.strokeStyle = "#3b82c4";
    loudCtx.lineWidth = 2;
    loudCtx.beginPath();
    for (let i = 0; i < HISTORY; i++) {
        const x = i * slot;
        const y = H - 3 - loudHistory[i] * (H - 8);
        i === 0 ? loudCtx.moveTo(x, y) : loudCtx.lineTo(x, y);
    }
    loudCtx.stroke();
}

function drawScope() {
    const W = scopeCanvas.width, H = scopeCanvas.height;
    const mid = H / 2;
    scopeCtx.clearRect(0, 0, W, H);

    scopeCtx.strokeStyle = "rgba(0,0,0,.14)";
    scopeCtx.lineWidth = 1;
    scopeCtx.beginPath();
    scopeCtx.moveTo(0, mid + .5);
    scopeCtx.lineTo(W, mid + .5);
    scopeCtx.stroke();

    const sampleAt = (x) => {
        const idx = Math.min(time.length - 1, Math.floor(x * (time.length - 1) / (W - 1)));
        return (time[idx] - 128) / 128;
    };

    scopeCtx.strokeStyle = "rgba(0,0,0,.35)";
    scopeCtx.lineWidth = 1;
    scopeCtx.beginPath();
    for (let x = 0; x < W; x++) {
        const y = mid + sampleAt(x) * (H - 8) / 2;
        x === 0 ? scopeCtx.moveTo(x, y) : scopeCtx.lineTo(x, y);
    }
    scopeCtx.stroke();

    scopeCtx.strokeStyle = "#3b82c4";
    scopeCtx.lineWidth = 2;
    scopeCtx.beginPath();
    for (let x = 0; x < W; x++) {
        let sum = 0, count = 0;
        for (let k = Math.max(0, x - 5); k <= Math.min(W - 1, x + 5); k++) {
            sum += sampleAt(k); count++;
        }
        const y = mid + (sum / count) * (H - 8) / 2;
        x === 0 ? scopeCtx.moveTo(x, y) : scopeCtx.lineTo(x, y);
    }
    scopeCtx.stroke();
}

function disarmFirstInteraction() {
    document.removeEventListener("click", startOnFirstInteraction);
}
function startOnFirstInteraction(e) {
    if (e.target.closest(".transport")) {
        disarmFirstInteraction();
        return;
    }
    audio.play().then(disarmFirstInteraction).catch(() => {});
}
document.addEventListener("click", startOnFirstInteraction);
audio.addEventListener("play", disarmFirstInteraction);

loadTrack(0, true);
