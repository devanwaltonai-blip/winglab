// The stand-in camera for the recordings.
//
// A recording studio with no window has no webcam, and nobody to hold things
// up to one. So when the page asks for the camera it is given this drawing
// instead: a desk-level view of a paddle sign being held up, either a green
// "go" paddle or an orange "turn" paddle, or nothing at all. The sign sways a
// little, the way a hand does, so no two samples are the same.
//
// Everything Winglab+ does with the picture afterwards (recording samples,
// training, recognising) is the real thing.
//
//   __camera.show("go" | "turn" | "none")
(() => {
  if (window.top !== window || !navigator.mediaDevices || window.__camera) return;
  const W = 640,
    H = 480;
  let canvas = null,
    ctx = null,
    showing = "none",
    shownAt = 0,
    previous = "none";

  function paddle(kind, rise, t) {
    // rise: 0 (below the picture) to 1 (held up).
    const sway = Math.sin(t * 1.7) * 0.07 + Math.sin(t * 2.9 + 1) * 0.035,
      cx = W * 0.5 + Math.sin(t * 1.1) * 26 + Math.sin(t * 2.3) * 9,
      cy = H * 0.43 + Math.cos(t * 1.3) * 14 + (1 - rise) * H * 0.95,
      r = 118 + Math.sin(t * 0.9) * 7;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(sway);
    // Handle.
    ctx.fillStyle = "#c79a63";
    ctx.strokeStyle = "rgba(60,36,12,.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-17, r - 10, 34, 330, 10);
    ctx.fill();
    ctx.stroke();
    // Disc, with a soft shadow.
    ctx.shadowColor = "rgba(20,24,40,.35)";
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = "#fbfbf8";
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = "transparent";
    const shade = ctx.createLinearGradient(0, -r, 0, r);
    if (kind === "go") {
      shade.addColorStop(0, "#35c46a");
      shade.addColorStop(1, "#1b9a4b");
    } else {
      shade.addColorStop(0, "#ff9f2e");
      shade.addColorStop(1, "#e9760c");
    }
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(0, 0, r - 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#fff";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (kind === "go") {
      // An arrow pointing up.
      ctx.lineWidth = 30;
      ctx.beginPath();
      ctx.moveTo(0, 56);
      ctx.lineTo(0, -44);
      ctx.moveTo(-46, -8);
      ctx.lineTo(0, -56);
      ctx.lineTo(46, -8);
      ctx.stroke();
    } else {
      // A clockwise turn arrow.
      ctx.lineWidth = 28;
      ctx.beginPath();
      ctx.arc(0, 4, 50, Math.PI * 0.75, Math.PI * 2.05);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(18, 14);
      ctx.lineTo(84, 14);
      ctx.lineTo(51, 62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw(now) {
    const t = now / 1000;
    // A quiet room: wall, a window's light, a shelf, a desk.
    const wall = ctx.createLinearGradient(0, 0, W, H);
    wall.addColorStop(0, "#dfe5ee");
    wall.addColorStop(1, "#c3ccd9");
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, H);
    const light = ctx.createRadialGradient(120, 90, 10, 120, 90, 330);
    light.addColorStop(0, "rgba(255,250,235,.9)");
    light.addColorStop(1, "rgba(255,250,235,0)");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#aab4c4";
    ctx.fillRect(430, 150, 210, 10);
    ctx.fillStyle = "#6f86b8";
    ctx.fillRect(455, 96, 22, 54);
    ctx.fillStyle = "#d9a441";
    ctx.fillRect(481, 108, 18, 42);
    ctx.fillStyle = "#58a39a";
    ctx.fillRect(503, 88, 26, 62);
    ctx.fillStyle = "#3f7d54";
    ctx.beginPath();
    ctx.ellipse(585, 120, 26, 34, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#b9764a";
    ctx.fillRect(570, 128, 32, 22);
    const desk = ctx.createLinearGradient(0, 400, 0, H);
    desk.addColorStop(0, "#b98d5f");
    desk.addColorStop(1, "#9c744b");
    ctx.fillStyle = desk;
    ctx.fillRect(0, 404, W, H - 404);

    // One sign lowers while the next one comes up.
    const since = (now - shownAt) / 1000,
      rising = Math.min(1, since / 0.45),
      ease = 1 - Math.pow(1 - rising, 3);
    if (previous !== "none" && rising < 1) paddle(previous, 1 - ease, t);
    if (showing !== "none") paddle(showing, previous === "none" ? ease : rising < 0.5 ? 0 : (rising - 0.5) * 2, t);

    // A camera's slight flicker, so even "nothing" is never the same twice.
    ctx.fillStyle = `rgba(255,255,255,${0.012 + Math.sin(t * 7) * 0.008})`;
    ctx.fillRect(0, 0, W, H);
    requestAnimationFrame(draw);
  }

  function start() {
    if (canvas) return;
    canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    ctx = canvas.getContext("2d");
    requestAnimationFrame(draw);
  }

  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (wanted) => {
    if (!wanted || !wanted.video) return real(wanted);
    start();
    return canvas.captureStream(30);
  };
  window.__camera = {
    show(kind) {
      if (kind === showing) return;
      previous = showing;
      showing = kind;
      shownAt = performance.now();
    },
  };
})();
