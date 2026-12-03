import type { Detection } from "../shared/detection";
import { colorRegions } from "../shared/detection";
let objects: Promise<
  import("@tensorflow-models/coco-ssd").ObjectDetection
> | null = null;
let gestures: Promise<
  import("@mediapipe/tasks-vision").GestureRecognizer
> | null = null;
const base = () => new URL("./vision/", location.href).href;
export function loadObjects() {
  if (!objects)
    objects = (async () => {
      const tf = await import("@tensorflow/tfjs");
      await tf.ready();
      const coco = await import("@tensorflow-models/coco-ssd");
      return coco.load({
        base: "lite_mobilenet_v2",
        modelUrl: base() + "objects/model.json",
      });
    })().catch((e) => {
      objects = null;
      throw e;
    });
  return objects;
}
export function loadGestures() {
  if (!gestures)
    gestures = (async () => {
      const mp = await import("@mediapipe/tasks-vision");
      const files = await mp.FilesetResolver.forVisionTasks(base() + "wasm");
      return mp.GestureRecognizer.createFromOptions(files, {
        baseOptions: { modelAssetPath: base() + "gesture_recognizer.task" },
        runningMode: "IMAGE",
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minTrackingConfidence: 0.6,
      });
    })().catch((e) => {
      gestures = null;
      throw e;
    });
  return gestures;
}
export async function detect(
  canvas: HTMLCanvasElement,
  enabled: { objects: boolean; gestures: boolean; colors: boolean },
): Promise<Detection[]> {
  const result: Detection[] = [];
  if (enabled.objects) {
    const model = await loadObjects();
    const detections = await model.detect(canvas, 12, 0.45);
    result.push(
      ...detections.map((d) => ({
        key: "object:" + d.class,
        kind: "object" as const,
        label: d.class,
        score: d.score,
        box: [
          d.bbox[0] / canvas.width,
          d.bbox[1] / canvas.height,
          d.bbox[2] / canvas.width,
          d.bbox[3] / canvas.height,
        ] as [number, number, number, number],
      })),
    );
  }
  if (enabled.gestures) {
    const model = await loadGestures();
    const hands = model.recognize(canvas);
    hands.gestures.forEach((list, i) => {
      const g = list[0],
        points = hands.landmarks[i];
      if (!g || g.categoryName === "None" || !points?.length) return;
      const xs = points.map((p) => p.x),
        ys = points.map((p) => p.y),
        x = Math.min(...xs),
        y = Math.min(...ys);
      result.push({
        key: "gesture:" + g.categoryName,
        kind: "gesture",
        label: g.categoryName,
        score: g.score,
        points,
        box: [x, y, Math.max(...xs) - x, Math.max(...ys) - y],
      });
    });
  }
  if (enabled.colors) {
    const small = document.createElement("canvas");
    small.width = 160;
    small.height = 120;
    const ctx = small.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(canvas, 0, 0, 160, 120);
    result.push(
      ...colorRegions(ctx.getImageData(0, 0, 160, 120).data, 160, 120),
    );
  }
  return result;
}
