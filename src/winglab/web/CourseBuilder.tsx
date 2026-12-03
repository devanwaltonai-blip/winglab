import React, { useRef, useState } from "react";
import {
  Box,
  TrafficCone,
  BrickWall,
  Flag,
  ImagePlus,
  PersonStanding,
  Wine,
  CircleDot,
  Armchair,
  DoorOpen,
  RotateCw,
  Undo2,
  Trash2,
  Plus,
  Copy,
} from "lucide-react";
import {
  COURSE_KINDS,
  COURSE_COLORS,
  courseItem,
  coursePreset,
  type Course,
  type CourseItem,
  type CourseKind,
} from "../shared/course";
import { NumberField, TextField } from "./Fields";

export const COURSE_ICONS = {
  wall: BrickWall,
  crate: Box,
  cone: TrafficCone,
  gate: DoorOpen,
  target: Flag,
  image: ImagePlus,
  person: PersonStanding,
  bottle: Wine,
  ball: CircleDot,
  chair: Armchair,
};
export function CourseBuilder({
  course,
  onChange,
  selected,
  onSelect,
  locked,
  historyCount,
  onUndo,
}: {
  course: Course;
  onChange: (c: Course) => void;
  selected: string;
  onSelect: (id: string) => void;
  locked: boolean;
  historyCount: number;
  onUndo: () => void;
}) {
  const [group, setGroup] = useState("obstacles"),
    [message, setMessage] = useState(
      "Add an object, then drag it on the map. Arrow keys move it, too.",
    ),
    [dragged, setDragged] = useState<{
      id: string;
      x: number;
      y: number;
    } | null>(null);
  const map = useRef<SVGSVGElement>(null),
    photo = useRef<HTMLInputElement>(null),
    gesture = useRef<{
      id: string;
      pointer: number;
      dx: number;
      dy: number;
      x: number;
      y: number;
    } | null>(null);
  const item = course.items.find((i) => i.id === selected);
  function commit(next: Course, text = "Course saved with your project.") {
    if (locked) return;
    onChange(next);
    setMessage(text);
  }
  function update(patch: Partial<CourseItem>) {
    if (item)
      commit({
        ...course,
        items: course.items.map((i) =>
          i.id === item.id ? { ...i, ...patch } : i,
        ),
      });
  }
  function add(kind: CourseKind) {
    if (course.items.length >= 24) {
      setMessage("A course can hold 24 objects. Remove one to add another.");
      return;
    }
    const i = courseItem(kind, {
      x: ((course.items.length % 3) - 1) * 100,
      y: -150 + (Math.floor(course.items.length / 3) % 3) * 60,
    });
    commit({ ...course, items: [...course.items, i] });
    onSelect(i.id);
  }
  function point(e: { clientX: number; clientY: number }) {
    const r = map.current!.getBoundingClientRect(),
      scale = Math.min(r.width / 640, r.height / 600),
      x = (e.clientX - r.left - (r.width - 640 * scale) / 2) / scale - 320,
      y = (e.clientY - r.top - (r.height - 600 * scale) / 2) / scale - 300;
    return {
      x: Math.max(-250, Math.min(250, Math.round(x / 10) * 10)),
      y: Math.max(-230, Math.min(230, Math.round(y / 10) * 10)),
    };
  }
  function remove() {
    if (item) {
      commit(
        { ...course, items: course.items.filter((i) => i.id !== item.id) },
        "Object removed. Undo restores it.",
      );
      onSelect("");
    }
  }
  async function loadPicture(file?: File) {
    if (!file || !item || locked) return;
    const id = item.id;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 15000000) {
      setMessage("Choose a JPG, PNG or WebP smaller than 15 MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas"),
        scale = Math.min(1, 640 / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas
        .getContext("2d")!
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.86);
      commit(
        {
          ...course,
          items: course.items.map((i) =>
            i.id === id ? { ...i, image: data } : i,
          ),
        },
        "Picture added. Your model will read the rendered camera pixels.",
      );
    } catch {
      setMessage("That image couldn’t be opened.");
    } finally {
      URL.revokeObjectURL(url);
      if (photo.current) photo.current.value = "";
    }
  }
  return (
    <aside className="course-builder" aria-label="Course builder">
      <div className="course-builder-title">
        <div>
          <h3>
            Course <span>{course.items.length} of 24</span>
          </h3>
          <p>Obstacles and targets for the simulator.</p>
        </div>
      </div>
      <div className="course-builder-scroll">
        <span className="course-section-label">Start from a preset</span>
        <div className="course-presets" aria-label="Course presets">
          {(
            [
              ["slalom", "Slalom"],
              ["targets", "Color hunt"],
              ["objects", "Object lab"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              disabled={locked}
              onClick={() => {
                commit(
                  coursePreset(id),
                  "Course loaded. Undo restores your previous layout.",
                );
                onSelect("");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="course-map-frame">
          <svg
            ref={map}
            viewBox="-320 -300 640 600"
            className="course-map"
            aria-label="Course map. Drag objects to arrange them."
            onPointerMove={(e) => {
              const g = gesture.current;
              if (!g || e.pointerId !== g.pointer) return;
              const p = point(e);
              g.x = Math.max(-250, Math.min(250, p.x - g.dx));
              g.y = Math.max(-230, Math.min(230, p.y - g.dy));
              setDragged({ id: g.id, x: g.x, y: g.y });
            }}
            onPointerUp={(e) => {
              const g = gesture.current;
              if (!g || e.pointerId !== g.pointer) return;
              gesture.current = null;
              setDragged(null);
              const original = course.items.find((i) => i.id === g.id);
              if (original && (original.x !== g.x || original.y !== g.y))
                commit({
                  ...course,
                  items: course.items.map((i) =>
                    i.id === g.id ? { ...i, x: g.x, y: g.y } : i,
                  ),
                });
            }}
            onPointerCancel={() => {
              gesture.current = null;
              setDragged(null);
            }}
          >
            <defs>
              <pattern
                id="course-map-grid"
                width="40"
                height="40"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M40 0H0V40"
                  fill="none"
                  stroke="#6799c332"
                  strokeWidth="2"
                />
              </pattern>
            </defs>
            <rect
              x="-300"
              y="-280"
              width="600"
              height="560"
              rx="16"
              fill="#0b1b31"
              stroke="#82b6ee66"
              strokeWidth="3"
            />
            <rect
              x="-300"
              y="-280"
              width="600"
              height="560"
              rx="16"
              fill="url(#course-map-grid)"
            />
            <circle r="58" fill="#17453f" stroke="#72ebc5" strokeWidth="3" />
            <text
              textAnchor="middle"
              y="13"
              fill="#c2ffe9"
              fontSize="40"
              fontWeight="700"
            >
              H
            </text>
            <text
              x="0"
              y="-252"
              textAnchor="middle"
              fill="#9abbdc"
              fontSize="24"
            >
              N
            </text>
            {course.items.map((i) => {
              const spec = COURSE_KINDS[i.kind],
                p = dragged?.id === i.id ? dragged : i,
                Icon = COURSE_ICONS[i.kind];
              return (
                <g
                  key={i.id}
                  role="button"
                  tabIndex={locked ? -1 : 0}
                  aria-label={`Move ${i.name}`}
                  aria-pressed={selected === i.id}
                  transform={`translate(${p.x} ${p.y})`}
                  className="course-map-object"
                  onPointerDown={(e) => {
                    if (locked || e.button !== 0) return;
                    e.preventDefault();
                    onSelect(i.id);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const p = point(e);
                    gesture.current = {
                      id: i.id,
                      pointer: e.pointerId,
                      dx: p.x - i.x,
                      dy: p.y - i.y,
                      x: i.x,
                      y: i.y,
                    };
                  }}
                  onClick={() => onSelect(i.id)}
                  onKeyDown={(e) => {
                    if (locked) return;
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(i.id);
                      return;
                    }
                    if (e.key === "Delete" || e.key === "Backspace") {
                      e.preventDefault();
                      commit({
                        ...course,
                        items: course.items.filter((v) => v.id !== i.id),
                      });
                      return;
                    }
                    if (
                      ![
                        "ArrowUp",
                        "ArrowDown",
                        "ArrowLeft",
                        "ArrowRight",
                      ].includes(e.key)
                    )
                      return;
                    e.preventDefault();
                    onSelect(i.id);
                    const step = e.shiftKey ? 40 : 10;
                    commit({
                      ...course,
                      items: course.items.map((v) =>
                        v.id === i.id
                          ? {
                              ...v,
                              x: Math.max(
                                -250,
                                Math.min(
                                  250,
                                  v.x +
                                    (e.key === "ArrowRight"
                                      ? step
                                      : e.key === "ArrowLeft"
                                        ? -step
                                        : 0),
                                ),
                              ),
                              y: Math.max(
                                -230,
                                Math.min(
                                  230,
                                  v.y +
                                    (e.key === "ArrowDown"
                                      ? step
                                      : e.key === "ArrowUp"
                                        ? -step
                                        : 0),
                                ),
                              ),
                            }
                          : v,
                      ),
                    });
                  }}
                >
                  <circle r="56" fill="transparent" />
                  <rect
                    x={(-spec.width * i.size) / 2}
                    y={(-spec.depth * i.size) / 2}
                    width={spec.width * i.size}
                    height={Math.max(18, spec.depth * i.size)}
                    rx="8"
                    fill={COURSE_COLORS[i.color]}
                    fillOpacity="0.7"
                    stroke={selected === i.id ? "#d2fff1" : "#c5dcf050"}
                    strokeWidth={selected === i.id ? 6 : 2}
                    transform={`rotate(${-i.rotation})`}
                  />
                  <Icon
                    x="-24"
                    y="-24"
                    width="48"
                    height="48"
                    color="#ecf6ff"
                    strokeWidth="3"
                    pointerEvents="none"
                  />
                </g>
              );
            })}
          </svg>
          <span>Drag to place. Each square is 40 cm.</span>
        </div>
        <div className="course-edit-actions">
          <button
            disabled={locked || !historyCount}
            onClick={() => {
              onUndo();
              onSelect("");
              setMessage("Course edit undone.");
            }}
          >
            <Undo2 size={15} />
            Undo
          </button>
          <button
            disabled={locked || !course.items.length}
            onClick={() => {
              commit(
                { ...course, items: [] },
                "Course cleared. Undo restores it.",
              );
              onSelect("");
            }}
          >
            <Trash2 size={15} />
            Clear
          </button>
          <label>
            <input
              type="checkbox"
              checked={course.collisions}
              disabled={locked}
              onChange={(e) =>
                commit({ ...course, collisions: e.target.checked })
              }
            />
            Collisions
          </label>
        </div>
        <span className="course-section-label">Add to the course</span>
        <div
          className="course-categories"
          role="group"
          aria-label="Course object category"
        >
          {["obstacles", "targets", "objects"].map((g) => (
            <button
              key={g}
              aria-pressed={group === g}
              onClick={() => setGroup(g)}
            >
              {g[0].toUpperCase() + g.slice(1)}
            </button>
          ))}
        </div>
        <div className="course-palette">
          {(Object.keys(COURSE_KINDS) as CourseKind[])
            .filter((k) => COURSE_KINDS[k].group === group)
            .map((k) => {
              const Icon = COURSE_ICONS[k];
              return (
                <button
                  key={k}
                  disabled={locked || course.items.length >= 24}
                  onClick={() => add(k)}
                >
                  <Icon size={18} />
                  <span>{COURSE_KINDS[k].name}</span>
                  <Plus size={15} />
                </button>
              );
            })}
        </div>
        {item && (
          <section
            className="course-inspector"
            aria-label="Selected course object"
          >
            <h4>{COURSE_KINDS[item.kind].name}</h4>
            <label>
              Name
              <TextField
                key={item.id}
                label="Course object name"
                maxLength={32}
                value={item.name}
                disabled={locked}
                onCommit={(name) => update({ name })}
              />
            </label>
            <div className="course-position">
              {(["x", "y"] as const).map((axis) => (
                <label key={axis}>
                  {axis.toUpperCase()} · cm
                  <NumberField
                    key={item.id + axis}
                    label={`Object ${axis.toUpperCase()} position`}
                    min={axis === "x" ? -250 : -230}
                    max={axis === "x" ? 250 : 230}
                    step={10}
                    value={item[axis]}
                    disabled={locked}
                    onCommit={(value) => update({ [axis]: value })}
                  />
                </label>
              ))}
              <label>
                Height · cm
                <NumberField
                  key={item.id + "height"}
                  label="Object height"
                  min={60}
                  max={190}
                  step={10}
                  value={item.height}
                  disabled={locked}
                  onCommit={(height) => update({ height })}
                />
              </label>
            </div>
            <div
              className="course-colors"
              role="group"
              aria-label="Object color"
            >
              {(
                Object.keys(COURSE_COLORS) as (keyof typeof COURSE_COLORS)[]
              ).map((color) => (
                <button
                  key={color}
                  style={
                    {
                      "--course-color": COURSE_COLORS[color],
                    } as React.CSSProperties
                  }
                  aria-label={`Color ${color}`}
                  aria-pressed={item.color === color}
                  disabled={locked}
                  onClick={() => update({ color })}
                >
                  <i />
                </button>
              ))}
            </div>
            {item.kind === "image" && (
              <div className="course-picture">
                {item.image && <img src={item.image} alt="Picture target" />}
                <button
                  disabled={locked}
                  onClick={() => photo.current?.click()}
                >
                  <ImagePlus size={15} />
                  {item.image ? "Replace picture" : "Upload a test picture"}
                </button>
                <p>
                  Use a new image to test your model. The class is predicted
                  from camera pixels.
                </p>
                <input
                  ref={photo}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void loadPicture(e.target.files?.[0])}
                />
              </div>
            )}
            <div className="course-item-actions">
              <button
                disabled={locked}
                onClick={() => update({ rotation: (item.rotation + 45) % 360 })}
              >
                <RotateCw size={15} />
                {item.rotation}°
              </button>
              <button
                disabled={locked || course.items.length >= 24}
                onClick={() => {
                  const clone = {
                    ...item,
                    id: crypto.randomUUID(),
                    x: Math.min(250, item.x + 50),
                    y: Math.min(230, item.y + 40),
                  };
                  commit({ ...course, items: [...course.items, clone] });
                  onSelect(clone.id);
                }}
              >
                <Copy size={15} />
                Copy
              </button>
              <button
                disabled={locked}
                onClick={remove}
                aria-label="Remove selected object"
              >
                <Trash2 size={15} />
              </button>
            </div>
          </section>
        )}
        <p className="course-builder-message" role="status">
          {message}
        </p>
        <p className="course-signal-note">
          A course only affects the simulator. Object and color blocks react to
          what is in the drone’s view; your own model reads the rendered
          camera picture.
        </p>
      </div>
    </aside>
  );
}
