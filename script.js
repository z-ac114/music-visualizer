// a combination of advent tutorial, ai tutorial and my code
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
const vectorCanvas = document.getElementById("vector");
const vectorCtx = vectorCanvas.getContext("2d");

const HISTORY = 64;
const loudHistory = new Float32Array(HISTORY);

const tracks = [
    { src: "tekit.mp3",   title: "Tek It",  cover: "tekit.jpg",   bpm: 147, beatsPerBar: 4, beatUnit: 4 },
    { src: "origami.mp3", title: "Origami", cover: "origami.jpg", bpm: 130, beatsPerBar: 4, beatUnit: 4 },
    { src: "hotelroom.mp3", title: "Hotel Room", cover: "hotelroom.jpg", bpm: 164, beatsPerBar: 4, beatUnit: 4, offset: 1.684},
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
    file.value = ""; // lets you re-select the same file later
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
        time = new Uint8Array(analyzer.fftSize);
        analyzer.connect(audioCtx.destination);
        analyzer.fftSize = 256;
        data = new Uint8Array(analyzer.frequencyBinCount);
        draw();
    }
    audioCtx.resume();

        function draw() {
        analyzer.getByteFrequencyData(data);
        analyzer.getByteTimeDomainData(time);
        const W = canvas.width, H = canvas.height;
        ctx.clearRect(0, 0, W, H);

        ctx.strokeStyle = "rgba(0, 0, 0, 0.07)";
        ctx.lineWidth = 1;
        for (let y = H / 4; y < H; y += H / 4) {
            ctx.beginPath();
            ctx.moveTo(0, y + 0.5);
            ctx.lineTo(W, y + 0.5);
            ctx.stroke();
        }

        const slot = W / BARS;
        const barW = slot * 0.35; 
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

            ctx.fillStyle = "rgba(59, 130, 196, 0.8)";
            ctx.beginPath();
            ctx.arc(x + barW / 2, H - peaks[i] * usable - 5, 2, 0, Math.PI * 2);
            ctx.fill();
        }
        if (currentTrack) {
            drawGauge();
        }
        drawWaveform();
        drawLoudness();
        drawVector();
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

    // 1. Faint dashed outer ring + solid inner ring
    g.strokeStyle = "#c9c7c0";
    g.lineWidth = 1;
    g.setLineDash([3, 4]);
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    g.setLineDash([]);
    g.beginPath(); g.arc(cx, cy, r - 18, 0, Math.PI * 2); g.stroke();

    // 2. Blue arc that fills through the current bar
    g.strokeStyle = "#3b82c4";
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, r - 9, start, start + SWEEP * Math.max(0.03, phase));
    g.stroke();

    // 3. Beat ticks around the dial (one per beat in the bar)
    const beatIndex = Math.floor(beats % currentTrack.beatsPerBar);
    for (let i = 0; i < currentTrack.beatsPerBar; i++) {
        const a = start + (i / currentTrack.beatsPerBar) * SWEEP;
        const inner = i === beatIndex ? r - 26 : r - 20;
        g.strokeStyle = i === beatIndex ? "#03497b" : "#c9c7c0";
        g.lineWidth = i === beatIndex ? 2 : 1;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        g.lineTo(cx + Math.cos(a) * (r - 11), cy + Math.sin(a) * (r - 11));
        g.stroke();
    }

    // 4. Rotating hand (starts outside the number so it never crosses the digits)
    const angle = start + phase * SWEEP;
    g.strokeStyle = "#1b1b1b";
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(cx + Math.cos(angle) * (r * 0.35), cy + Math.sin(angle) * (r * 0.35));
    g.lineTo(cx + Math.cos(angle) * (r - 4), cy + Math.sin(angle) * (r - 4));
    g.stroke();

    // 5. Bar number in the center
    g.fillStyle = "#1b1b1b";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(bar), cx, cy + 1);
    g.font = "bold 28px 'Courier New', monospace";
}

function drawWaveform() {
    const W = waveCanvas.width, H = waveCanvas.height;
    waveCtx.clearRect(0, 0, W, H);

    waveCtx.strokeStyle = "rgba(0,0,0,.07)";
    waveCtx.beginPath();
    waveCtx.moveTo(0, H / 2 + .5);
    waveCtx.lineTo(W, H / 2 + .5);
    waveCtx.stroke();

    const step = Math.max(1, Math.floor(time.length / W));

    // Fine gray vertical sticks, one per sample
    waveCtx.strokeStyle = "rgba(0,0,0,.22)";
    waveCtx.lineWidth = 1;
    for (let x = 0; x < W; x += 2) {
        const v = ((time[x * step] ?? 128) - 128) / 128;
        const h = Math.abs(v) * (H - 6) / 2;
        waveCtx.beginPath();
        waveCtx.moveTo(x + .5, H / 2 - h);
        waveCtx.lineTo(x + .5, H / 2 + h);
        waveCtx.stroke();
    }

    // Blue line connecting the samples
    waveCtx.strokeStyle = "#3b82c4";
    waveCtx.lineWidth = 1.4;
    waveCtx.beginPath();
    for (let x = 0; x < W; x += 2) {
        const v = ((time[x * step] ?? 128) - 128) / 128;
        const y = H / 2 + v * (H - 8) / 2;
        x === 0 ? waveCtx.moveTo(x, y) : waveCtx.lineTo(x, y);
    }
    waveCtx.stroke();
}

function pushHistory(arr, value) {
    arr.copyWithin(0, 1);  // shift every element one slot left
    arr[arr.length - 1] = value;
}

function drawLoudness() {
    const W = loudCanvas.width, H = loudCanvas.height;
    loudCtx.clearRect(0, 0, W, H);

    // RMS = root mean square of the normalized samples
    let sum = 0;
    for (let i = 0; i < time.length; i++) {
        const v = (time[i] - 128) / 128;
        sum += v * v;
    }
    const rms = Math.min(1, Math.sqrt(sum / time.length) * 2.2);
    pushHistory(loudHistory, rms);

    const slot = W / HISTORY;
    loudCtx.fillStyle = "rgba(0,0,0,.16)";
    for (let i = 0; i < HISTORY; i++) {
        const h = loudHistory[i] * (H - 6);
        loudCtx.fillRect(i * slot, H - h, Math.max(1, slot - 1), h);
    }

    loudCtx.strokeStyle = "#3b82c4";
    loudCtx.lineWidth = 1.4;
    loudCtx.beginPath();
    for (let i = 0; i < HISTORY; i++) {
        const x = i * slot;
        const y = H - 3 - loudHistory[i] * (H - 8);
        i === 0 ? loudCtx.moveTo(x, y) : loudCtx.lineTo(x, y);
    }
    loudCtx.stroke();
}

function drawVector() {
    const W = vectorCanvas.width, H = vectorCanvas.height;
    const cx = W / 2, cy = H / 2;
    const r = Math.min(W, H) * 0.4;

    vectorCtx.clearRect(0, 0, W, H);

    vectorCtx.strokeStyle = "#c9c7c0";
    vectorCtx.lineWidth = 1;
    vectorCtx.beginPath(); vectorCtx.arc(cx, cy, r, 0, Math.PI * 2); vectorCtx.stroke();
    vectorCtx.beginPath();
    vectorCtx.moveTo(cx - r - 6, cy); vectorCtx.lineTo(cx + r + 6, cy);
    vectorCtx.moveTo(cx, cy - r - 4); vectorCtx.lineTo(cx, cy + r + 4);
    vectorCtx.stroke();

    vectorCtx.strokeStyle = "#03497b";
    vectorCtx.lineWidth = 1;
    vectorCtx.beginPath();
    const offset = Math.floor(time.length / 4);
    for (let i = 0; i < time.length - offset; i += 2) {
        const x = cx + ((time[i] - 128) / 128) * r;
        const y = cy + ((time[i + offset] - 128) / 128) * r;
        i === 0 ? vectorCtx.moveTo(x, y) : vectorCtx.lineTo(x, y);
    }
    vectorCtx.stroke();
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