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

const tracks = [
    { src: "tekit.mp3",   title: "Tek It",  cover: "tekit.jpg",   bpm: 147, beatsPerBar: 4, beatUnit: 4 },
    { src: "origami.mp3", title: "Origami", cover: "origami.jpg", bpm: 130, beatsPerBar: 4, beatUnit: 4 },
    { src: "hotelroom.mp3", title: "Hotel Room", cover: "hotelroom.jpg", bpm: 164, beatsPerBar: 4, beatUnit: 4 },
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
        draw();
    }
    audioCtx.resume();

        function draw() {
        analyzer.getByteFrequencyData(data);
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
        requestAnimationFrame(draw);
    }
};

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