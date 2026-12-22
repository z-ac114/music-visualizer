// a combination of advent tutorial, ai tutorial and my code
const file = document.getElementById("file");
const audio = document.getElementById("audio");
const canvas = document.getElementById("spectrum");
const ctx = canvas.getContext("2d");
const titleEl = document.getElementById("trackTitle");

const tracks = [
    { src: "tekit.mp3",   title: "Tek It",  cover: "tekit.jpg",   bpm: 147, beatsPerBar: 4, beatUnit: 4 },
    { src: "origami.mp3", title: "Origami", cover: "origami.jpg", bpm: 130, beatsPerBar: 4, beatUnit: 4 },
];

let currentTrack = null;
let currentIndex = -1;

function loadTrack(index, autoplay = true) {
    const track = tracks[index];
    if (!track) return;
    const oldSrc = audio.src;
    audio.src = track.src;
    if (oldSrc.startsWith("blob:")) URL.revokeObjectURL(oldSrc);
    currentTrack = track;
    currentIndex = index;
    titleEl.textContent = track.title;
    setCover(track.cover);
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
const cover = document.getElementById("cover");
loadTrack(0, false);
function setCover(src) {
    if (src) {
        cover.src = src;
        cover.hidden = false;
    } else {
        cover.removeAttribute("src");
    }
}

cover.onerror = () => cover.removeAttribute("src");
file.onchange = () => {
    if (!file.files.length) return;

    const oldSrc = audio.src;
    audio.src = URL.createObjectURL(file.files[0]);
    if (oldSrc.startsWith("blob:")) URL.revokeObjectURL(oldSrc);

    currentTrack = null;
    currentIndex = -1;
    titleEl.textContent = file.files[0].name
        .replace(/\.[^.]+$/, "")
        .replace(/_/g, " ")
        .toUpperCase();
        setCover(null);
    audio.play().catch(() => {});
};

let audioCtx;
let analyzer;
let data;

audio.onplay = () => {
    if (!audioCtx) {
        audioCtx = new AudioContext();
        const source = audioCtx.createMediaElementSource(audio);
        analyzer = audioCtx.createAnalyser();
        source.connect(analyzer);
        analyzer.connect(audioCtx.destination);
        analyzer.fftSize = 128;
        data = new Uint8Array(analyzer.frequencyBinCount);
        draw();
    }
    audioCtx.resume();

    function draw() {
        analyzer.getByteFrequencyData(data);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const barWidth = canvas.width / data.length;
        ctx.fillStyle = "#7fc7fa";
        for (let i = 0; i < data.length; i++) {
            const height = (data[i] / 255) * canvas.height;
            ctx.fillRect(i * barWidth, canvas.height - height, barWidth - 1, height);
        }
        requestAnimationFrame(draw);
    }
};
