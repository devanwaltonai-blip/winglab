import type { HeadState, ImageClass, TrainingPoint } from "../shared/project";
import type * as TF from "@tensorflow/tfjs";
let cached: { head: HeadState; model: TF.Sequential } | null = null;
async function network(classes: number) {
  const tf = await import("@tensorflow/tfjs");
  await tf.ready();
  const model = tf.sequential();
  model.add(
    tf.layers.dense({
      inputShape: [1280],
      units: 64,
      activation: "relu",
      kernelInitializer: tf.initializers.glorotUniform({ seed: 42 }),
    }),
  );
  model.add(
    tf.layers.dense({
      units: classes,
      activation: "softmax",
      kernelInitializer: tf.initializers.glorotUniform({ seed: 24 }),
    }),
  );
  return model;
}
export async function trainClassifier(
  classes: ImageClass[],
  epochs: number,
  onEpoch: (point: TrainingPoint) => void,
  signal: AbortSignal,
): Promise<HeadState> {
  if (classes.some((c) => c.examples.length < 3))
    throw Error("Add at least three examples to each class.");
  const tf = await import("@tensorflow/tfjs"),
    model = await network(classes.length),
    optimizer = tf.train.adam(0.003);
  const min = Math.min(...classes.map((c) => c.examples.length)),
    holdout = min >= 5 ? Math.max(1, Math.floor(min * 0.2)) : 0;
  const trainX: number[][] = [],
    trainY: number[][] = [],
    valX: number[][] = [],
    valY: number[][] = [];
  classes.forEach((c, index) => {
    const examples = [...c.examples]
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, min);
    examples.forEach((e, i) => {
      const y = classes.map((_, n) => (n === index ? 1 : 0));
      (i < holdout ? valX : trainX).push(e.features);
      (i < holdout ? valY : trainY).push(y);
    });
  });
  const xs = tf.tensor2d(trainX),
    ys = tf.tensor2d(trainY),
    vx = valX.length ? tf.tensor2d(valX) : null,
    vy = valY.length ? tf.tensor2d(valY) : null,
    history: TrainingPoint[] = [];
  model.compile({
    optimizer,
    loss: "categoricalCrossentropy",
    metrics: ["accuracy"],
  });
  try {
    await model.fit(xs, ys, {
      epochs,
      batchSize: Math.min(16, trainX.length),
      shuffle: true,
      ...(vx && vy
        ? { validationData: [vx, vy] as [TF.Tensor, TF.Tensor] }
        : {}),
      callbacks: {
        onEpochEnd: async (epoch, logs) => {
          if (signal.aborted) {
            model.stopTraining = true;
            return;
          }
          const point = {
            epoch: epoch + 1,
            loss: Number(logs?.loss ?? 0),
            accuracy: Number(logs?.acc ?? logs?.accuracy ?? 0),
            ...(vx
              ? { validation: Number(logs?.val_acc ?? logs?.val_accuracy ?? 0) }
              : {}),
          };
          history.push(point);
          onEpoch(point);
          await tf.nextFrame();
        },
      },
    });
    if (signal.aborted) throw Error("Training cancelled.");
    const weights = await Promise.all(
      model.getWeights().map(async (w) => Array.from(await w.data())),
    );
    return {
      format: "winglab-dense-v1",
      labels: classes.map((c) => c.id),
      weights,
      epochs,
      history,
      validationSamples: valX.length,
    };
  } finally {
    xs.dispose();
    ys.dispose();
    vx?.dispose();
    vy?.dispose();
    model.dispose();
    optimizer.dispose();
  }
}
export async function classify(features: number[], head: HeadState) {
  const tf = await import("@tensorflow/tfjs");
  if (cached?.head !== head) {
    cached?.model.dispose();
    const model = await network(head.labels.length),
      shapes = [
        [1280, 64],
        [64],
        [64, head.labels.length],
        [head.labels.length],
      ];
    const weights = head.weights.map((w, i) => tf.tensor(w, shapes[i]));
    model.setWeights(weights);
    weights.forEach((w) => w.dispose());
    cached = { head, model };
  }
  const input = tf.tensor2d([features]),
    output = cached!.model.predict(input) as TF.Tensor;
  try {
    return Array.from(await output.data())
      .map((score, i) => ({ id: head.labels[i], score }))
      .sort((a, b) => b.score - a.score);
  } finally {
    input.dispose();
    output.dispose();
  }
}
