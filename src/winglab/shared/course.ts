import type { Detection } from "./detection";

export const COURSE_COLORS = {
  red: "#f25169",
  yellow: "#ffce52",
  green: "#42dda0",
  blue: "#4fa4ff",
};
export type CourseColor = keyof typeof COURSE_COLORS;
export const COURSE_KINDS = {
  wall: {
    name: "Wall",
    width: 110,
    depth: 24,
    height: 140,
    group: "obstacles",
  },
  crate: {
    name: "Crate",
    width: 65,
    depth: 65,
    height: 65,
    group: "obstacles",
  },
  cone: { name: "Cone", width: 42, depth: 42, height: 65, group: "obstacles" },
  gate: {
    name: "Flight gate",
    width: 140,
    depth: 22,
    height: 170,
    group: "targets",
  },
  target: {
    name: "Color target",
    width: 70,
    depth: 12,
    height: 140,
    group: "targets",
  },
  image: {
    name: "Picture target",
    width: 80,
    depth: 12,
    height: 145,
    group: "targets",
  },
  person: {
    name: "Person",
    width: 48,
    depth: 36,
    height: 160,
    group: "objects",
  },
  bottle: {
    name: "Bottle",
    width: 28,
    depth: 28,
    height: 75,
    group: "objects",
  },
  ball: {
    name: "Sports ball",
    width: 44,
    depth: 44,
    height: 44,
    group: "objects",
  },
  chair: { name: "Chair", width: 60, depth: 60, height: 95, group: "objects" },
} as const;
export type CourseKind = keyof typeof COURSE_KINDS;
export interface CourseItem {
  id: string;
  kind: CourseKind;
  name: string;
  x: number;
  y: number;
  rotation: number;
  size: number;
  height: number;
  color: CourseColor;
  image?: string;
}
export interface Course {
  items: CourseItem[];
  collisions: boolean;
}
export interface CoursePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
export const emptyCourse = (): Course => ({ items: [], collisions: true });
const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));
export function courseItem(
  kind: CourseKind,
  extra: Partial<CourseItem> = {},
): CourseItem {
  return {
    id: crypto.randomUUID(),
    kind,
    name: COURSE_KINDS[kind].name,
    x: 0,
    y: -170,
    rotation: 0,
    size: 1,
    height: COURSE_KINDS[kind].height,
    color: "red",
    ...extra,
  };
}
export function parseCourse(raw: unknown): Course {
  if (raw === undefined) return emptyCourse();
  const c = raw as Course;
  if (
    !c ||
    !Array.isArray(c.items) ||
    c.items.length > 24 ||
    typeof c.collisions !== "boolean"
  )
    throw Error("Invalid simulator course.");
  const ids = new Set<string>();
  return {
    collisions: c.collisions,
    items: c.items.map((i) => {
      if (
        !i ||
        !Object.hasOwn(COURSE_KINDS, i.kind) ||
        ![i.x, i.y, i.rotation, i.size, i.height].every(Number.isFinite)
      )
        throw Error("Invalid course object.");
      if (
        i.image &&
        (i.kind !== "image" ||
          typeof i.image !== "string" ||
          i.image.length > 750000 ||
          !/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(i.image))
      )
        throw Error("Invalid picture target. Use a JPG, PNG or WebP image.");
      const id =
        typeof i.id === "string" &&
        /^[a-zA-Z0-9-]{1,80}$/.test(i.id) &&
        !ids.has(i.id)
          ? i.id
          : crypto.randomUUID();
      ids.add(id);
      return {
        id,
        kind: i.kind,
        name: String(i.name || COURSE_KINDS[i.kind].name).slice(0, 32),
        x: clamp(i.x, -250, 250),
        y: clamp(i.y, -230, 230),
        rotation: ((i.rotation % 360) + 360) % 360,
        size: clamp(i.size, 0.5, 1.5),
        height: clamp(
          i.height,
          i.kind === "image" || i.kind === "target" ? 60 : 30,
          190,
        ),
        color: Object.hasOwn(COURSE_COLORS, i.color) ? i.color : "red",
        ...(i.image ? { image: i.image } : {}),
      };
    }),
  };
}
export function coursePreset(name: "slalom" | "targets" | "objects"): Course {
  if (name === "slalom")
    return {
      collisions: true,
      items: [
        courseItem("cone", { x: -80, y: -80, color: "yellow" }),
        courseItem("cone", { x: 80, y: -170, color: "yellow" }),
        courseItem("wall", { x: 180, y: -90, rotation: 90, color: "blue" }),
        courseItem("gate", { x: -100, y: -210, color: "green" }),
      ],
    };
  if (name === "targets")
    return {
      collisions: true,
      items: [
        courseItem("target", { x: -150, y: -190, color: "red" }),
        courseItem("target", { x: 0, y: -210, color: "green" }),
        courseItem("target", { x: 150, y: -190, color: "blue" }),
        courseItem("gate", { x: 0, y: 180, color: "yellow" }),
      ],
    };
  return {
    collisions: true,
    items: [
      courseItem("bottle", { x: -105, y: -180, color: "green" }),
      courseItem("person", { x: 100, y: -205, color: "blue" }),
      courseItem("ball", { x: 15, y: -160, color: "yellow" }),
      courseItem("chair", { x: 180, y: 50, rotation: 315, color: "red" }),
    ],
  };
}
interface Box {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
}
export function courseParts(i: CourseItem): Box[] {
  const spec = COURSE_KINDS[i.kind],
    w = spec.width * i.size,
    d = spec.depth * i.size,
    h = i.height;
  if (i.kind === "gate")
    return [
      { x: -w / 2 + 7, y: 0, z: h / 2, w: 14, d, h },
      { x: w / 2 - 7, y: 0, z: h / 2, w: 14, d, h },
      { x: 0, y: 0, z: h - 7, w, d, h: 14 },
    ];
  if (i.kind === "target" || i.kind === "image")
    return [
      { x: 0, y: 0, z: (h - 60) / 2, w: 9, d: 9, h: Math.max(5, h - 60) },
      { x: 0, y: 0, z: h - 30, w, d, h: 60 },
    ];
  return [{ x: 0, y: 0, z: h / 2, w, d, h }];
}
function local(i: CourseItem, p: { x: number; y: number; z: number }) {
  const a = (i.rotation * Math.PI) / 180,
    dx = p.x - i.x,
    dy = p.y - i.y;
  return {
    x: dx * Math.cos(a) - dy * Math.sin(a),
    y: dx * Math.sin(a) + dy * Math.cos(a),
    z: p.z,
  };
}
function pointInBox(p: { x: number; y: number; z: number }, b: Box, r = 0) {
  return (
    Math.abs(p.x - b.x) <= b.w / 2 + r &&
    Math.abs(p.y - b.y) <= b.d / 2 + r &&
    p.z + 10 >= b.z - b.h / 2 &&
    p.z - 10 <= b.z + b.h / 2
  );
}
// Swept checks prevent a long movement or a reduced-motion jump tunnelling through a wall.
export function courseCollision(
  course: Course,
  from: CoursePose,
  to: CoursePose,
): CourseItem | undefined {
  if (!course.collisions) return;
  const count = Math.max(
    1,
    Math.ceil(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / 8),
  );
  for (let step = 0; step <= count; step++) {
    const t = step / count,
      p = {
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
        z: from.z + (to.z - from.z) * t + 18,
      };
    for (const item of course.items)
      if (courseParts(item).some((b) => pointInBox(local(item, p), b, 24)))
        return item;
  }
}
function rayBox(
  origin: { x: number; y: number; z: number },
  end: { x: number; y: number; z: number },
  b: Box,
) {
  let near = 0,
    far = 1;
  for (const [axis, half] of [
    ["x", b.w / 2],
    ["y", b.d / 2],
    ["z", b.h / 2],
  ] as const) {
    const delta = end[axis] - origin[axis],
      min = b[axis] - half,
      max = b[axis] + half;
    if (Math.abs(delta) < 0.00001) {
      if (origin[axis] < min || origin[axis] > max) return false;
    } else {
      const t1 = (min - origin[axis]) / delta,
        t2 = (max - origin[axis]) / delta;
      near = Math.max(near, Math.min(t1, t2));
      far = Math.min(far, Math.max(t1, t2));
      if (near > far) return false;
    }
  }
  return near < 0.98 && far > 0.01;
}
export function visibleCourseItems(course: Course, f: CoursePose) {
  const yaw = (f.yaw * Math.PI) / 180,
    pitch = (8 * Math.PI) / 180,
    tanV = Math.tan(Math.PI / 6),
    tanH = (tanV * 4) / 3;
  const eye = {
    x: f.x + Math.sin(yaw) * 28,
    y: f.y - Math.cos(yaw) * 28,
    z: f.z + 23,
  };
  return course.items.flatMap((item) => {
    const s = COURSE_KINDS[item.kind],
      h = item.height,
      w = s.width * item.size,
      d = s.depth * item.size;
    const center = {
      x: item.x,
      y: item.y,
      z: item.kind === "target" || item.kind === "image" ? h - 30 : h / 2,
    };
    const dx = center.x - eye.x,
      dy = center.y - eye.y,
      dz = center.z - eye.z,
      forward = dx * Math.sin(yaw) - dy * Math.cos(yaw),
      depth = forward * Math.cos(pitch) - dz * Math.sin(pitch);
    if (depth < 15 || depth > 600) return [];
    if (
      course.items.some(
        (other) =>
          other.id !== item.id &&
          courseParts(other).some((b) =>
            rayBox(local(other, eye), local(other, center), b),
          ),
      )
    )
      return [];
    const bottom = item.kind === "target" || item.kind === "image" ? h - 60 : 0,
      projected: number[][] = [],
      a = (item.rotation * Math.PI) / 180;
    for (const x of [-w / 2, w / 2])
      for (const y of [-d / 2, d / 2])
        for (const z of [bottom, h]) {
          const wx = item.x + x * Math.cos(a) + y * Math.sin(a) - eye.x,
            wy = item.y - x * Math.sin(a) + y * Math.cos(a) - eye.y,
            wz = z - eye.z;
          const fwd = wx * Math.sin(yaw) - wy * Math.cos(yaw),
            dep = fwd * Math.cos(pitch) - wz * Math.sin(pitch);
          if (dep > 8)
            projected.push([
              0.5 + (wx * Math.cos(yaw) + wy * Math.sin(yaw)) / dep / tanH / 2,
              0.5 -
                (wz * Math.cos(pitch) + fwd * Math.sin(pitch)) / dep / tanV / 2,
            ]);
        }
    if (!projected.length) return [];
    const x0 = Math.max(0, Math.min(...projected.map((p) => p[0]))),
      y0 = Math.max(0, Math.min(...projected.map((p) => p[1]))),
      x1 = Math.min(1, Math.max(...projected.map((p) => p[0]))),
      y1 = Math.min(1, Math.max(...projected.map((p) => p[1])));
    if (x1 - x0 < 0.025 || y1 - y0 < 0.025) return [];
    return [
      {
        item,
        box: [x0, y0, x1 - x0, y1 - y0] as [number, number, number, number],
      },
    ];
  });
}
export function courseDetections(
  course: Course,
  flight: CoursePose,
): Detection[] {
  return visibleCourseItems(course, flight).flatMap(({ item, box }) => {
    const label = (
      {
        person: "person",
        bottle: "bottle",
        ball: "sports ball",
        chair: "chair",
      } as Partial<Record<CourseKind, string>>
    )[item.kind];
    const entries: Detection[] =
      item.kind === "image"
        ? []
        : [
            {
              key: "color:" + item.color,
              kind: "color",
              label: item.color,
              score: 1,
              box,
            },
          ];
    if (label)
      entries.push({
        key: "object:" + label,
        kind: "object",
        label,
        score: 1,
        box,
      });
    return entries;
  });
}
