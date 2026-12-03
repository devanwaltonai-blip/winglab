import { CATALOG, spec, type BlockType } from "./catalog";
import { emptyCourse, parseCourse, type Course } from "./course";
export type { BlockType } from "./catalog";
export interface Block {
  id: string;
  type: BlockType;
  value: number;
  direction: string;
  label: string;
  children: Block[];
  otherwise?: Block[];
}
export interface Example {
  id: string;
  image: string;
  features: number[];
}
export interface ImageClass {
  id: string;
  name: string;
  color: string;
  examples: Example[];
}
export interface TrainingPoint {
  epoch: number;
  loss: number;
  accuracy: number;
  validation?: number;
}
export interface HeadState {
  format: "winglab-dense-v1";
  labels: string[];
  weights: number[][];
  epochs: number;
  history: TrainingPoint[];
  validationSamples: number;
}
export interface StackPosition {
  x: number;
  y: number;
}
export interface LooseStack extends StackPosition {
  id: string;
  blocks: Block[];
}
export interface WorkspaceLayout {
  run: StackPosition;
  stacks: LooseStack[];
}
export const newWorkspace = (): WorkspaceLayout => ({
  run: { x: 32, y: 40 },
  stacks: [],
});
export interface Project {
  version: 1;
  name: string;
  classes: ImageClass[];
  blocks: Block[];
  threshold: number;
  trained: boolean;
  head?: HeadState;
  workspace?: WorkspaceLayout;
  course?: Course;
}
export const COLORS = [
  "#60a5fa",
  "#36e0c2",
  "#f8bb55",
  "#c4a1ff",
  "#fb87a7",
  "#a2da66",
];
export const uid = () => globalThis.crypto.randomUUID();
export function block(type: BlockType, extra: Partial<Block> = {}): Block {
  const s = spec(type);
  return {
    id: uid(),
    type,
    value: s.initial ?? 1,
    direction: "forward",
    label:
      s.condition === "object"
        ? "person"
        : s.condition === "gesture"
          ? "Open_Palm"
          : s.condition === "color"
            ? "red"
            : s.condition === "text"
              ? "My discovery"
              : "class-1",
    children: [],
    ...(s.otherwise ? { otherwise: [] } : {}),
    ...extra,
  };
}
export function newProject(): Project {
  return {
    version: 1,
    name: "My first flight lab",
    classes: [
      { id: "class-1", name: "Go", color: COLORS[0], examples: [] },
      { id: "class-2", name: "Turn", color: COLORS[1], examples: [] },
      { id: "class-3", name: "Background", color: COLORS[2], examples: [] },
    ],
    blocks: [
      block("takeoff"),
      block("repeat", {
        children: [
          block("if", { children: [block("forward")] }),
          block("if", { label: "class-2", children: [block("turn")] }),
          block("wait"),
        ],
      }),
      block("land"),
    ],
    threshold: 80,
    trained: false,
    workspace: newWorkspace(),
    course: emptyCourse(),
  };
}
export function normalize(features: number[]): number[] {
  const norm = Math.sqrt(features.reduce((n, v) => n + v * v, 0)) || 1;
  return features.map((v) => v / norm);
}
export function parseProject(raw: unknown): Project {
  const p = raw as Project;
  if (
    !p ||
    p.version !== 1 ||
    !Array.isArray(p.classes) ||
    p.classes.length < 2 ||
    p.classes.length > 6 ||
    !Array.isArray(p.blocks)
  )
    throw Error("Choose a Winglab project with 2–6 image classes.");
  const seen = new Set<string>();
  const classes = p.classes.map((c, i) => {
    if (
      typeof c.id !== "string" ||
      !c.id ||
      c.id.length > 80 ||
      seen.has(c.id) ||
      !Array.isArray(c.examples) ||
      c.examples.length > 80
    )
      throw Error("Invalid image classes.");
    seen.add(c.id);
    return {
      id: c.id,
      name: String(c.name || "Class " + (i + 1)).slice(0, 32),
      color: COLORS[i],
      examples: c.examples.map((e) => {
        if (
          !Array.isArray(e.features) ||
          e.features.length !== 1280 ||
          !e.features.every(
            (v) => Number.isFinite(v) && Math.abs(v) <= 1.0001,
          ) ||
          typeof e.image !== "string" ||
          e.image.length > 50000 ||
          !/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(e.image)
        )
          throw Error("Invalid image example.");
        return { id: uid(), image: e.image, features: normalize(e.features) };
      }),
    };
  });
  let total = 0;
  function blocks(list: Block[], depth = 0): Block[] {
    if (!Array.isArray(list) || (depth > 3 && list.length))
      throw Error("This block stack is too deeply nested.");
    return list.map((b) => {
      if (++total > 120 || !b || !CATALOG.some((s) => s.type === b.type))
        throw Error("Invalid or too many blocks.");
      const s = spec(b.type);
      return block(b.type, {
        value: Math.max(
          s.min ?? 1,
          Math.min(s.max ?? 10, Math.round(Number(b.value) || s.initial || 1)),
        ),
        direction: ["forward", "back", "left", "right", "up", "down"].includes(
          b.direction,
        )
          ? b.direction
          : "forward",
        label:
          s.condition === "custom"
            ? seen.has(b.label)
              ? b.label
              : classes[0].id
            : String(b.label ?? "").slice(0, 120),
        children: s.container ? blocks(b.children ?? [], depth + 1) : [],
        ...(s.otherwise
          ? { otherwise: blocks(b.otherwise ?? [], depth + 1) }
          : {}),
      });
    });
  }
  let head: HeadState | undefined;
  if (p.head) {
    const h = p.head;
    const lengths = [1280 * 64, 64, 64 * classes.length, classes.length];
    if (
      h.format !== "winglab-dense-v1" ||
      JSON.stringify(h.labels) !== JSON.stringify(classes.map((c) => c.id)) ||
      !Array.isArray(h.weights) ||
      h.weights.length !== 4 ||
      h.weights.some(
        (w, i) =>
          !Array.isArray(w) ||
          w.length !== lengths[i] ||
          !w.every((v) => Number.isFinite(v) && Math.abs(v) < 1000),
      )
    )
      throw Error("Invalid trained model weights.");
    head = {
      ...h,
      history: Array.isArray(h.history) ? h.history.slice(0, 100) : [],
    };
  }
  const program = blocks(p.blocks);
  const position = (
    value: Partial<StackPosition> | undefined,
  ): StackPosition => ({
    x: Math.max(16, Math.min(6000, Number.isFinite(value?.x) ? value!.x! : 32)),
    y: Math.max(16, Math.min(6000, Number.isFinite(value?.y) ? value!.y! : 40)),
  });
  let workspace = newWorkspace();
  if (p.workspace) {
    if (
      !p.workspace.run ||
      !Array.isArray(p.workspace.stacks) ||
      p.workspace.stacks.length > 120
    )
      throw Error("Invalid block workspace.");
    workspace = {
      run: position(p.workspace.run),
      stacks: p.workspace.stacks.map((s) => {
        if (!s || !Array.isArray(s.blocks) || !s.blocks.length)
          throw Error("Invalid loose stack.");
        return { id: uid(), ...position(s), blocks: blocks(s.blocks) };
      }),
    };
  }
  return {
    version: 1,
    name: String(p.name || "My flight lab").slice(0, 60),
    classes,
    blocks: program,
    workspace,
    course: parseCourse(p.course),
    threshold: Math.min(99, Math.max(50, Number(p.threshold) || 80)),
    trained: !!head && !!p.trained,
    head,
  };
}
export function countBlocks(blocks: Block[]): number {
  return blocks.reduce(
    (n, b) => n + 1 + countBlocks(b.children) + countBlocks(b.otherwise ?? []),
    0,
  );
}
export function editBlocks(
  list: Block[],
  id: string,
  edit: (b: Block) => Block | null,
): Block[] {
  return list.flatMap((b) => {
    if (b.id === id) {
      const next = edit(b);
      return next ? [next] : [];
    }
    return [
      {
        ...b,
        children: editBlocks(b.children, id, edit),
        ...(b.otherwise
          ? { otherwise: editBlocks(b.otherwise, id, edit) }
          : {}),
      },
    ];
  });
}
// Kept for older analysis scripts; the studio trains and uses the neural head.
export function predict(features: number[], classes: ImageClass[]) {
  const q = normalize(features);
  const scores = classes.map((c) => {
    const nearest = c.examples
      .map((e) => e.features.reduce((n, v, i) => n + v * q[i], 0))
      .sort((a, b) => b - a)
      .slice(0, 3);
    return {
      id: c.id,
      score: nearest.length
        ? nearest.reduce((n, v) => n + v, 0) / nearest.length
        : -1,
    };
  });
  const max = Math.max(...scores.map((s) => s.score)),
    exp = scores.map((s) => ({ ...s, score: Math.exp((s.score - max) * 20) })),
    sum = exp.reduce((n, s) => n + s.score, 0);
  return exp
    .map((s) => ({ ...s, score: s.score / sum }))
    .sort((a, b) => b.score - a.score);
}
