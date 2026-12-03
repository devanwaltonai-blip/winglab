// Turns recorded takes and a narration into finished videos.
//
// A narration is one continuous reading with a long pause between scenes.
// narration() finds those pauses, so each scene knows how long its words
// last; the scenes are then recorded to fit (tour.mjs, quickstart.mjs), and
// assemble() cuts everything together.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ffmpeg from "ffmpeg-static";
import { workDir } from "./studio.mjs";

export const FPS = 30;
/** Quiet before the words of a scene start, and after they end. */
export const LEAD = 0.5;
export const TAIL = 0.55;

export function ff(args, { quiet = true } = {}) {
  const run = spawnSync(ffmpeg, ["-hide_banner", "-y", ...args], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  if (run.status !== 0)
    throw Error(`ffmpeg failed:\n${(run.stderr ?? "").split("\n").slice(-15).join("\n")}`);
  return quiet ? "" : run.stderr;
}

/**
 * Finds the scenes in a narration: the stretches of speech between pauses of
 * 0.7 s or more. Each scene also lists where its sentences start (shorter
 * pauses), measured from the start of the scene.
 */
export function narration(file) {
  const log = spawnSync(
    ffmpeg,
    ["-hide_banner", "-i", file, "-af", "silencedetect=noise=-35dB:d=0.26", "-f", "null", "-"],
    { encoding: "utf8" },
  ).stderr;
  const total = (() => {
    const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
    return +m[1] * 3600 + +m[2] * 60 + +m[3];
  })();
  const pauses = [...log.matchAll(/silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g)]
    .map((m) => ({ end: +m[1], start: +m[1] - +m[2], length: +m[2] }))
    .filter((p) => p.end < total - 0.05 && p.start > 0.2);
  const scenes = [];
  let start = 0,
    cues = [0];
  for (const pause of pauses) {
    if (pause.length >= 0.7) {
      scenes.push({ start, end: pause.start, cues });
      start = pause.end;
      cues = [0];
    } else cues.push(+(pause.end - start).toFixed(2));
  }
  scenes.push({ start, end: total, cues });
  return scenes.map((s, i) => ({
    index: i,
    start: +s.start.toFixed(3),
    end: +s.end.toFixed(3),
    length: +(s.end - s.start).toFixed(3),
    cues: s.cues,
  }));
}

/**
 * Makes an even 30-frames-a-second clip of exactly `length` seconds from a
 * take. The last frame is held if the take is short.
 *
 * `squeeze` shortens waits nobody needs to sit through, such as a model
 * training: [[fromMark, toMark, seconds]] plays the stretch between two
 * marks of the take in the given number of seconds.
 */
export function clip(take, out, { length, squeeze = [], from = 0 }) {
  const folder = path.join(workDir, "takes", take);
  const info = JSON.parse(fs.readFileSync(path.join(folder, "take.json"), "utf8"));
  const mark = (label) => {
    const found = info.marks.find((m) => m.label === label);
    if (!found) throw Error(`The take "${take}" has no mark "${label}".`);
    return found.at;
  };
  const spans = squeeze
    .map(([a, b, seconds]) => ({ a: mark(a) + 0.35, b: mark(b) - 0.1, seconds }))
    .filter((s) => s.b - s.a > s.seconds);
  /** Where a moment of the take lands in the clip. */
  const place = (t) => {
    let shift = 0;
    for (const s of spans) {
      if (t >= s.b) shift += s.b - s.a - s.seconds;
      else if (t > s.a) shift += (t - s.a) * (1 - s.seconds / (s.b - s.a));
    }
    return t - shift;
  };
  const lines = ["ffconcat version 1.0"];
  info.frames.forEach((frame, i) => {
    const next = info.frames[i + 1]?.at ?? Math.max(info.length, frame.at + 0.04);
    lines.push(`file '${frame.file}'`, `duration ${Math.max(0.001, place(next) - place(frame.at)).toFixed(4)}`);
  });
  lines.push(`file '${info.frames.at(-1).file}'`);
  fs.writeFileSync(path.join(folder, "frames.txt"), lines.join("\n"));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  ff([
    "-f", "concat", "-safe", "0", "-i", path.join(folder, "frames.txt"),
    "-vf",
    `trim=start=${from},setpts=PTS-STARTPTS,fps=${FPS},scale=1920:1080:flags=lanczos,tpad=stop_mode=clone:stop_duration=30,format=yuv420p`,
    "-t", length.toFixed(3),
    "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-r", String(FPS),
    out,
  ]);
  return out;
}

/**
 * Cuts scene clips and the narration together.
 *   parts: [{ clips: [file, …], scene }]  each part's clips already add up
 *          to the part's length (LEAD + words + its tail)
 * Writes the video, and a captions file beside it when texts are given.
 */
export function assemble({ parts, audio, out, lengths, texts }) {
  const list = path.join(workDir, path.basename(out) + ".clips.txt");
  fs.writeFileSync(
    list,
    parts.flatMap((p) => p.clips).map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n"),
  );
  // The narration, scene by scene, each starting LEAD into its part.
  const filters = [],
    labels = [];
  let total = 0;
  parts.forEach((part, i) => {
    const s = part.scene,
      length = lengths[i];
    // Real silence in front, then the words, then silence to the end of the
    // part. (adelay only moves timestamps along, which the joins below
    // ignore, so every part came out short and the voice ran ahead.)
    const even = "aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono";
    const head = Math.max(0, s.start - 0.04);
    filters.push(
      `anullsrc=r=44100:cl=mono,atrim=end=${(LEAD - (s.start - head)).toFixed(3)},${even}[q${i}]`,
      `[1:a]atrim=start=${head}:end=${s.end + 0.12},asetpts=PTS-STARTPTS,afade=t=in:d=0.03,${even}[w${i}]`,
      `[q${i}][w${i}]concat=n=2:v=0:a=1,apad=whole_dur=${length.toFixed(3)},atrim=end=${length.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`,
    );
    labels.push(`[a${i}]`);
    total += length;
  });
  filters.push(`${labels.join("")}concat=n=${parts.length}:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11[a]`);
  filters.push(`[0:v]fade=t=in:d=0.35,fade=t=out:st=${(total - 0.5).toFixed(2)}:d=0.5[v]`);
  ff([
    "-f", "concat", "-safe", "0", "-i", list,
    "-i", audio,
    "-filter_complex", filters.join(";"),
    "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p",
    "-profile:v", "high", "-r", String(FPS), "-g", String(FPS * 2),
    "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
    "-movflags", "+faststart", "-t", total.toFixed(3),
    out,
  ]);
  // Check the voice landed where the pictures expect it: each part's words
  // should start LEAD seconds into the part.
  const pcm = spawnSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-i", out, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], {
    maxBuffer: 1 << 28,
  }).stdout;
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2));
  let begins = 0;
  parts.forEach((part, i) => {
    let n = Math.max(0, Math.round((begins - 0.2) * 8000));
    while (n < samples.length && Math.abs(samples[n]) < 500) n++;
    const off = n / 8000 - (begins + LEAD);
    if (Math.abs(off) > 0.15)
      console.log(`  ! the words of part ${i + 1} start ${off.toFixed(2)} s away from where they should`);
    begins += lengths[i];
  });
  if (Math.abs(samples.length / 8000 - total) > 0.1)
    console.log(`  ! the sound runs ${(samples.length / 8000).toFixed(2)} s, the pictures ${total.toFixed(2)} s`);
  if (texts) {
    const stamp = (t) => {
      const ms = Math.round(t * 1000),
        pad = (n, w = 2) => String(n).padStart(w, "0");
      return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
    };
    const cues = ["WEBVTT", ""];
    let at = 0;
    parts.forEach((part, i) => {
      const lines = texts[i],
        starts = part.scene.cues;
      // One caption per sentence where the pauses line up with the text,
      // otherwise the scene's words are shared out evenly.
      const even = lines.length !== starts.length;
      const chars = lines.reduce((n, l) => n + l.length, 0);
      let run = 0;
      lines.forEach((line, j) => {
        const from = even ? (run / chars) * part.scene.length : starts[j];
        run += line.length;
        const to = even ? (run / chars) * part.scene.length : (starts[j + 1] ?? part.scene.length + 0.1) - 0.05;
        cues.push(`${stamp(at + LEAD + from)} --> ${stamp(at + LEAD + to)}`, line, "");
      });
      at += lengths[i];
    });
    fs.writeFileSync(out.replace(/\.mp4$/, ".vtt"), cues.join("\n"));
  }
  return total;
}

/** A short silent loop for the page, from a stretch of a clip. */
export function loop(source, out, { from = 0, length, width = 1280 }) {
  ff([
    "-ss", from.toFixed(2), "-i", source, "-t", length.toFixed(2),
    "-vf", `scale=${width}:-2:flags=lanczos,format=yuv420p`,
    "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-profile:v", "high",
    "-r", String(FPS), "-movflags", "+faststart",
    out,
  ]);
}

/** One frame as a picture, for a video's poster or a page illustration. */
export function still(source, out, at, width = 1920) {
  ff(["-ss", at.toFixed(2), "-i", source, "-frames:v", "1", "-vf", `scale=${width}:-2:flags=lanczos`, "-q:v", "3", out]);
}
