import { normalize } from "../shared/project";
let modelPromise: Promise<import("@tensorflow/tfjs").LayersModel> | null = null;
export async function loadVision() {
  if (!modelPromise)
    modelPromise = (async () => {
      const tf = await import("@tensorflow/tfjs");
      await tf.ready();
      return tf.loadLayersModel(
        new URL("./model/model.json", location.href).href,
      );
    })().catch((e) => {
      modelPromise = null;
      throw Error(
        "The vision engine could not load. Refresh while the local server is running. " +
          e.message,
      );
    });
  return modelPromise;
}
export async function features(
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
) {
  const model = await loadVision();
  const tf = await import("@tensorflow/tfjs");
  const tensor = tf.tidy(() => {
    const width =
        source instanceof HTMLVideoElement ? source.videoWidth : source.width,
      height =
        source instanceof HTMLVideoElement ? source.videoHeight : source.height;
    const side = Math.min(width, height),
      canvas = document.createElement("canvas");
    canvas.width = 224;
    canvas.height = 224;
    canvas
      .getContext("2d")!
      .drawImage(
        source,
        (width - side) / 2,
        (height - side) / 2,
        side,
        side,
        0,
        0,
        224,
        224,
      );
    const pixels = tf.browser.fromPixels(canvas);
    const input = tf.image
      .resizeBilinear(pixels, [224, 224])
      .toFloat()
      .div(127.5)
      .sub(1)
      .expandDims(0);
    return (model.predict(input) as import("@tensorflow/tfjs").Tensor).mean([
      1, 2,
    ]);
  });
  try {
    return normalize(Array.from(await tensor.data()));
  } finally {
    tensor.dispose();
  }
}
export function thumbnail(
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
) {
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  const width =
      source instanceof HTMLVideoElement ? source.videoWidth : source.width,
    height =
      source instanceof HTMLVideoElement ? source.videoHeight : source.height,
    side = Math.min(width, height);
  ctx.fillStyle = "#0b1525";
  ctx.fillRect(0, 0, 96, 96);
  ctx.drawImage(
    source,
    (width - side) / 2,
    (height - side) / 2,
    side,
    side,
    0,
    0,
    96,
    96,
  );
  return canvas.toDataURL("image/jpeg", 0.65);
}
