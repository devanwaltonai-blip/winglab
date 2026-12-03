export interface Detection {
  key: string;
  kind: "object" | "gesture" | "color";
  label: string;
  score: number;
  box?: [number, number, number, number];
  points?: { x: number; y: number }[];
}
export interface VisionSnapshot {
  at: number;
  source: "webcam" | "drone" | "file" | "simulator";
  detections: Detection[];
  width: number;
  height: number;
  ms: number;
}
export const emptyVision = (): VisionSnapshot => ({
  at: 0,
  source: "webcam",
  detections: [],
  width: 640,
  height: 480,
  ms: 0,
});
export function colorRegions(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): Detection[] {
  const mask = new Uint8Array(width * height),
    quality = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const r = data[i * 4] / 255,
      g = data[i * 4 + 1] / 255,
      b = data[i * 4 + 2] / 255,
      max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      d = max - min;
    if (max < 0.22 || d / (max || 1) < 0.48) continue;
    let h =
      d === 0
        ? 0
        : max === r
          ? 60 * (((g - b) / d) % 6)
          : max === g
            ? 60 * ((b - r) / d + 2)
            : 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
    let index = 0,
      dist = 0;
    if (h < 25 || h > 335) {
      index = 1;
      dist = Math.min(h, 360 - h) / 30;
    } else if (h >= 38 && h <= 78) {
      index = 2;
      dist = Math.abs(h - 60) / 30;
    } else if (h >= 85 && h <= 165) {
      index = 3;
      dist = Math.abs(h - 120) / 55;
    } else if (h >= 190 && h <= 265) {
      index = 4;
      dist = Math.abs(h - 235) / 55;
    }
    mask[i] = index;
    quality[i] = Math.max(0.5, 1 - dist * 0.4);
  }
  const largest = new Map<
      number,
      {
        size: number;
        x0: number;
        y0: number;
        x1: number;
        y1: number;
        q: number;
      }
    >(),
    queue = new Int32Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    const color = mask[i];
    if (!color) continue;
    let front = 0,
      end = 1;
    queue[0] = i;
    mask[i] = 0;
    let size = 0,
      x0 = width,
      y0 = height,
      x1 = 0,
      y1 = 0,
      q = 0;
    while (front < end) {
      const p = queue[front++],
        x = p % width,
        y = Math.floor(p / width);
      size++;
      q += quality[p];
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const n of [
        x > 0 ? p - 1 : -1,
        x < width - 1 ? p + 1 : -1,
        y > 0 ? p - width : -1,
        y < height - 1 ? p + width : -1,
      ])
        if (n >= 0 && mask[n] === color) {
          mask[n] = 0;
          queue[end++] = n;
        }
    }
    if (
      size >= Math.max(20, width * height * 0.004) &&
      size > (largest.get(color)?.size ?? 0)
    )
      largest.set(color, { size, x0, y0, x1, y1, q });
  }
  return [...largest].map(([color, r]) => {
    const label = ["", "red", "yellow", "green", "blue"][color];
    return {
      key: "color:" + label,
      kind: "color" as const,
      label,
      score: r.q / r.size,
      box: [
        r.x0 / width,
        r.y0 / height,
        (r.x1 - r.x0 + 1) / width,
        (r.y1 - r.y0 + 1) / height,
      ] as [number, number, number, number],
    };
  });
}
export function trackingVelocity(
  target: Detection | undefined,
  age: number,
  follow: boolean,
  previousError = 0,
) {
  if (!target?.box || age > 700) return { rc: [0, 0, 0, 0], error: 0 };
  const [x, y, w, h] = target.box,
    error = x + w / 2 - 0.5,
    vertical = 0.5 - (y + h / 2),
    yaw =
      Math.abs(error) < 0.07
        ? 0
        : Math.round(
            Math.max(
              -25,
              Math.min(25, error * 58 + (error - previousError) * 16),
            ),
          ),
    up =
      Math.abs(vertical) < 0.12
        ? 0
        : Math.round(Math.max(-12, Math.min(12, vertical * 30))),
    area = w * h,
    forward = follow ? (area < 0.07 ? 12 : area > 0.24 ? -12 : 0) : 0;
  return { rc: [0, forward, up, yaw], error };
}
