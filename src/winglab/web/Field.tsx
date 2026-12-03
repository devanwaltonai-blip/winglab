import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Maximize2,
  Minimize2,
  RotateCcw,
  Route,
  Radio,
  Shapes,
} from "lucide-react";
import {
  mountFlightScene,
  type FlightView,
  type SimulatorFrame,
} from "./FlightScene";
import { CourseBuilder } from "./CourseBuilder";
import type { Course } from "../shared/course";
import type { Detection } from "../shared/detection";
import "./simulator.css";
import "./course.css";
export interface Flight {
  x: number;
  y: number;
  z: number;
  yaw: number;
  airborne: boolean;
  trail: { x: number; y: number }[];
}
export const initialFlight = (): Flight => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  airborne: false,
  trail: [],
});
export function DroneArt({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 240 160"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="m83 62-34-22m108 22 34-22M84 89l-36 22m108-22 36 22"
        stroke="#a7bcd8"
        strokeWidth="12"
        strokeLinecap="round"
      />
      {[
        [48, 39],
        [192, 39],
        [48, 112],
        [192, 112],
      ].map(([x, y]) => (
        <g key={x + "," + y}>
          <ellipse
            cx={x}
            cy={y}
            rx="32"
            ry="14"
            fill="#13233c"
            stroke="#89b7e8"
            strokeWidth="4"
          />
          <ellipse cx={x} cy={y} rx="25" ry="4" fill="#afdaff" />
        </g>
      ))}
      <path
        d="M85 57q35-15 70 0l-4 38q-31 14-62 0Z"
        fill="#ecf6ff"
        stroke="#8cc2f7"
        strokeWidth="3"
      />
      <path d="M93 60q27-8 54 0" stroke="#fff" strokeWidth="4" />
      <rect x="105" y="90" width="30" height="18" rx="6" fill="#455675" />
      <circle
        cx="120"
        cy="100"
        r="7"
        fill="#071225"
        stroke="#65f4db"
        strokeWidth="3"
      />
    </svg>
  );
}
export function Field({
  flight,
  signal,
  running,
  course,
  onCourseChange,
  onUseCourse,
  courseActive,
  onFrame,
  visible,
  locked,
  detections,
  modelPrediction,
  collision,
  paused,
  courseUndoCount,
  onUndoCourse,
  onReset,
  overlay,
}: {
  flight: Flight;
  signal: string;
  running: boolean;
  course: Course;
  onCourseChange: (course: Course) => void;
  onUseCourse: () => void;
  courseActive: boolean;
  onFrame: (frame: SimulatorFrame) => void;
  visible: boolean;
  locked: boolean;
  detections: Detection[];
  modelPrediction: string;
  collision: string;
  paused: boolean;
  courseUndoCount: number;
  onUndoCourse: () => void;
  onReset: () => void;
  /** Shown in the corner of the arena, such as a live camera thumbnail. */
  overlay?: React.ReactNode;
}) {
  const [view, setView] = useState<FlightView>("arena"),
    [expanded, setExpanded] = useState(false),
    [trail, setTrail] = useState(true),
    [reset, setReset] = useState(0),
    [fallback, setFallback] = useState(false),
    [editing, setEditing] = useState(false),
    [selected, setSelected] = useState(""),
    [previewHeight, setPreviewHeight] = useState(80),
    [dockBottom, setDockBottom] = useState(12);
  const host = useRef<HTMLDivElement>(null),
    expandButton = useRef<HTMLButtonElement>(null),
    reading = useRef({
      flight,
      view,
      trail,
      reset,
      course,
      selected,
      visible,
      cameraActive: courseActive,
      onFrame,
      previewAltitude: null as number | null,
      paused,
    });
  const previewAltitude = !flight.airborne && !running ? previewHeight : null;
  reading.current = {
    flight,
    view,
    trail,
    reset,
    course,
    selected: editing ? selected : "",
    visible,
    cameraActive: courseActive && !editing,
    onFrame,
    previewAltitude,
    paused,
  };
  useEffect(() => {
    if (locked) setEditing(false);
  }, [locked]);
  useEffect(() => {
    if (!visible) {
      setExpanded(false);
      setEditing(false);
    }
  }, [visible]);
  useEffect(() => {
    if (!host.current || fallback) return;
    return mountFlightScene(
      host.current,
      () => reading.current,
      () => setFallback(true),
    );
  }, [expanded, fallback]);
  useEffect(() => {
    if (!expanded) return;
    const dock = document.querySelector(".launch-bar"),
      measure = () =>
        setDockBottom(
          dock
            ? Math.max(12, innerHeight - dock.getBoundingClientRect().top + 8)
            : 12,
        ),
      key = (event: KeyboardEvent) => {
        if (event.key === "Escape") setExpanded(false);
      };
    measure();
    const observer = new ResizeObserver(measure);
    if (dock) observer.observe(dock);
    window.addEventListener("resize", measure);
    window.addEventListener("keydown", key);
    expandButton.current?.focus();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("keydown", key);
    };
  }, [expanded]);
  const courseButton = (
    <button
      className="simulator-course-button"
      disabled={locked || fallback}
      aria-pressed={editing}
      aria-label="Build a simulator course"
      onClick={() => {
        onUseCourse();
        setExpanded(true);
        setEditing(!editing);
        setView("top");
      }}
    >
      <Shapes size={16} />
      <span>{editing ? "Done" : "Build course"}</span>
    </button>
  );
  const expandButtonNode = (
    <button
      className="simulator-expand"
      ref={expandButton}
      onClick={() => {
        setEditing(false);
        setExpanded(!expanded);
      }}
      aria-label={expanded ? "Close expanded simulator" : "Expand simulator"}
      title={expanded ? "Back to blocks (Esc)" : "Make the simulator bigger"}
    >
      {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      {expanded && <span>Back to blocks</span>}
    </button>
  );
  const landed = !flight.airborne && !running;
  const content = (
    <section
      className={`flight-simulator ${expanded ? "simulator-expanded" : ""}`}
      aria-label="Flight simulator"
      style={expanded ? { bottom: dockBottom } : undefined}
    >
      {expanded && (
        <header className="simulator-header">
          <h3>{editing ? "Course builder" : "Simulator"}</h3>
          <div className="simulator-header-actions">
            {courseButton}
            {expandButtonNode}
          </div>
        </header>
      )}
      <div className="simulator-world">
        {fallback ? (
          <FlatField flight={flight} signal="" running={running} />
        ) : (
          <div
            className={`simulator-renderer ${editing ? "is-editing" : ""}`}
            ref={host}
          />
        )}
        <div className="simulator-corner start">
          <div
            className={`simulator-flight-state ${flight.airborne ? "airborne" : ""}`}
          >
            <i />
            {flight.airborne
              ? "Flying"
              : running
                ? "Starting"
                : flight.trail.length
                  ? "Landed"
                  : "Ready"}
          </div>
          {landed && !editing && (flight.trail.length > 0 || collision) && (
            <button
              className="simulator-reset"
              aria-label="Reset sandbox"
              title="Put the drone back on the pad and clear its trail"
              disabled={locked}
              onClick={onReset}
            >
              <RotateCcw size={14} />
              Reset
            </button>
          )}
        </div>
        {!expanded && (
          <div className="simulator-corner end">
            {courseButton}
            {expandButtonNode}
          </div>
        )}
        {signal && (
          <div className="simulator-signal">
            <Radio size={15} />
            <span>
              Pretending it sees <b>{signal}</b>
            </span>
          </div>
        )}
        {collision && !editing && (
          <div className="simulator-collision" role="status">
            {collision}
          </div>
        )}
        {course.items.length > 0 && !editing && expanded && (
          <div className="simulator-course-banner">
            {course.items.length} course objects · collisions{" "}
            {course.collisions ? "on" : "off"}
          </div>
        )}
        {courseActive && !editing && (
          <div className="simulator-sensors">
            <span>Drone camera sees</span>
            <b>
              {[...new Set(detections.map((d) => d.label))].join(" · ") ||
                "Nothing in view"}
            </b>
            <small>{modelPrediction}</small>
          </div>
        )}
        {courseActive && !editing && previewAltitude !== null && (
          <label className="simulator-preview-height">
            <span>Camera height</span>
            <select
              aria-label="Simulator preview camera height"
              value={previewHeight}
              disabled={locked}
              onChange={(e) => setPreviewHeight(Number(e.target.value))}
            >
              {[40, 80, 120, 160].map((h) => (
                <option key={h} value={h}>
                  {h} cm
                </option>
              ))}
            </select>
          </label>
        )}
        {view === "drone" && !editing && (
          <svg
            className="simulator-detections"
            viewBox="0 0 480 360"
            preserveAspectRatio="xMidYMid meet"
            aria-label="Simulated course detections"
          >
            {detections
              .filter((d) => d.kind === "object")
              .map(
                (d, i) =>
                  d.box && (
                    <g key={d.key + i}>
                      <rect
                        x={d.box[0] * 480}
                        y={d.box[1] * 360}
                        width={d.box[2] * 480}
                        height={d.box[3] * 360}
                        stroke="#63e6e2"
                        strokeWidth="2"
                        fill="none"
                        rx="5"
                      />
                      <rect
                        x={d.box[0] * 480}
                        y={Math.max(0, d.box[1] * 360 - 22)}
                        width={Math.min(180, d.label.length * 8 + 14)}
                        height="22"
                        fill="#63e6e2"
                        rx="5"
                      />
                      <text
                        x={d.box[0] * 480 + 7}
                        y={Math.max(16, d.box[1] * 360 - 7)}
                      >
                        {d.label}
                      </text>
                    </g>
                  ),
              )}
          </svg>
        )}
        {expanded && (
          <div className="simulator-flight-reading">
            <b>
              {Math.round(flight.z)}
              <span>cm altitude</span>
            </b>
            <i />
            <b>
              {((Math.round(flight.yaw) % 360) + 360) % 360}°
              <span>heading</span>
            </b>
          </div>
        )}
        {expanded && (
          <div className="simulator-scale">
            Arena 6 × 5.6 m · 40 cm grid
            {!fallback &&
              view !== "drone" &&
              view !== "follow" &&
              " · drag to orbit, scroll to zoom"}
          </div>
        )}
        {overlay && !editing && (
          <div className="simulator-overlay">{overlay}</div>
        )}
        {editing && (
          <CourseBuilder
            course={course}
            historyCount={courseUndoCount}
            onUndo={onUndoCourse}
            onChange={onCourseChange}
            selected={selected}
            onSelect={setSelected}
            locked={locked}
          />
        )}
      </div>
      <div className="simulator-controls">
        {!fallback && (
          <div
            className="segmented small simulator-views"
            role="group"
            aria-label="Simulator camera view"
          >
            {(
              [
                ["arena", "Arena", "See the whole arena. Click again to recenter."],
                ["top", "Top", "Look straight down. Click again to recenter."],
                ["follow", "Follow", "Chase the drone"],
                ["drone", "Drone", "See through the drone’s camera"],
              ] as const
            ).map(([id, name, hint]) => (
              <button
                key={id}
                className={view === id ? "active" : ""}
                aria-pressed={view === id}
                title={hint}
                onClick={() => {
                  setView(id);
                  setReset((r) => r + 1);
                  if (id === "drone") {
                    onUseCourse();
                    setEditing(false);
                  }
                }}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {!fallback && expanded && (
          <div className="simulator-tools">
            <button
              aria-label="Show flight trail"
              aria-pressed={trail}
              onClick={() => setTrail(!trail)}
              title={trail ? "Hide the flight trail" : "Show the flight trail"}
            >
              <Route size={16} />
              <span>Trail</span>
            </button>
          </div>
        )}
        {fallback && (
          <span className="simulator-map-note">
            Flight map · 3D isn’t available on this device
          </span>
        )}
      </div>
    </section>
  );
  return expanded
    ? createPortal(
        content,
        document.querySelector(".studio-shell") ?? document.body,
      )
    : content;
}

function FlatField({
  flight,
  signal,
  running,
}: {
  flight: Flight;
  signal: string;
  running: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    current = useRef({ flight, signal, running });
  current.current = { flight, signal, running };
  useEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext("2d")!,
      motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const resize = new ResizeObserver(() => {
      el.width = el.clientWidth * Math.min(devicePixelRatio, 2);
      el.height = el.clientHeight * Math.min(devicePixelRatio, 2);
    });
    resize.observe(el);
    function draw(time: number) {
      const dpr = Math.min(devicePixelRatio, 2),
        w = el.width / dpr,
        h = el.height / dpr;
      if (w < 1 || h < 1) {
        frame = requestAnimationFrame(draw);
        return;
      }
      const { flight: f, running: r, signal: s } = current.current;
      const t = motion.matches ? 0 : time,
        scale = Math.min(w / 670, h / 390),
        cx = w * 0.5,
        cy = h * 0.68,
        iso = (x: number, y: number, z = 0): [number, number] => [
          cx + (x - y) * 0.58 * scale,
          cy + (x + y) * 0.25 * scale - z * 0.72 * scale,
        ];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const bg = ctx.createRadialGradient(cx, h * 0.5, 0, cx, h * 0.5, w * 0.7);
      bg.addColorStop(0, "#102948");
      bg.addColorStop(1, "#060f1e");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#34629255";
      ctx.lineWidth = 1;
      for (let i = -360; i <= 360; i += 40) {
        ctx.beginPath();
        ctx.moveTo(...iso(i, -320));
        ctx.lineTo(...iso(i, 320));
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(...iso(-360, i));
        ctx.lineTo(...iso(360, i));
        ctx.stroke();
      }
      ctx.strokeStyle = "#4589caaa";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(...iso(-360, 0));
      ctx.lineTo(...iso(360, 0));
      ctx.moveTo(...iso(0, -320));
      ctx.lineTo(...iso(0, 320));
      ctx.stroke();
      for (const [x, y] of [
        [-250, -180],
        [250, -180],
        [-250, 180],
        [250, 180],
      ]) {
        const base = iso(x, y),
          top = iso(x, y, 80);
        ctx.strokeStyle = "#3b82f678";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(...base);
        ctx.lineTo(...top);
        ctx.stroke();
        ctx.fillStyle = "#4da3ff";
        ctx.shadowColor = "#3b82f6";
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(top[0], top[1], 3, 0, 7);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "#3485d766";
        ctx.beginPath();
        ctx.ellipse(base[0], base[1], 9, 4, 0, 0, 7);
        ctx.stroke();
      }
      const pad = iso(0, 0);
      ctx.save();
      ctx.translate(...pad);
      ctx.scale(1, 0.43);
      ctx.strokeStyle = "#66d6ff";
      ctx.fillStyle = "#14395f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 55 * scale, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = "#8cdcff77";
      ctx.beginPath();
      ctx.arc(0, 0, 65 * scale, 0, 7);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `bold ${36 * scale}px monospace`;
      ctx.fillStyle = "#87d0ff";
      ctx.textAlign = "center";
      ctx.fillText("H", 0, 13 * scale);
      ctx.restore();
      if (f.trail.length > 1) {
        ctx.strokeStyle = "#4de9d4";
        ctx.shadowColor = "#4de9d4";
        ctx.shadowBlur = 8;
        ctx.lineWidth = 3;
        ctx.beginPath();
        f.trail.forEach((p, i) => {
          const xy = iso(p.x, p.y);
          i ? ctx.lineTo(...xy) : ctx.moveTo(...xy);
        });
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      const p = iso(f.x, f.y, f.z + (f.airborne ? Math.sin(t / 500) * 3 : 0)),
        shadow = iso(f.x, f.y);
      ctx.fillStyle = "#0008";
      ctx.beginPath();
      ctx.ellipse(shadow[0], shadow[1], 37 * scale, 11 * scale, 0, 0, 7);
      ctx.fill();
      if (f.airborne) {
        ctx.setLineDash([3, 5]);
        ctx.strokeStyle = "#76aaff55";
        ctx.beginPath();
        ctx.moveTo(...shadow);
        ctx.lineTo(...p);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.save();
      ctx.translate(...p);
      ctx.scale(scale * 1.2, scale * 1.2);
      ctx.rotate(((f.yaw * Math.PI) / 180) * 0.18);
      ctx.strokeStyle = "#97b4d2";
      ctx.lineCap = "round";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-28, -15);
      ctx.lineTo(28, 15);
      ctx.moveTo(28, -15);
      ctx.lineTo(-28, 15);
      ctx.stroke();
      for (const [x, y] of [
        [-31, -17],
        [31, -17],
        [-31, 17],
        [31, 17],
      ]) {
        ctx.fillStyle = "#152741";
        ctx.strokeStyle = "#80b4e8";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(x, y, 18, 8, 0, 0, 7);
        ctx.fill();
        ctx.stroke();
        const spin = r ? t / 25 : 0;
        ctx.strokeStyle = "#d6eeff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(spin) * 13, y - Math.sin(spin) * 5);
        ctx.lineTo(x + Math.cos(spin) * 13, y + Math.sin(spin) * 5);
        ctx.stroke();
      }
      ctx.fillStyle = "#f2f9ff";
      ctx.strokeStyle = "#81b8ed";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-18, -15, 36, 30, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#304d73";
      ctx.beginPath();
      ctx.roundRect(-8, 10, 16, 10, 4);
      ctx.fill();
      ctx.fillStyle = "#4cf5d0";
      ctx.shadowColor = "#4cf5d0";
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.arc(0, 15, 3, 0, 7);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
      if (s) {
        ctx.font = "bold 18px sans-serif";
        const width = ctx.measureText(s).width;
        ctx.fillStyle = "#123c55";
        ctx.strokeStyle = "#4de9d4";
        ctx.beginPath();
        ctx.roundRect(
          p[0] - width / 2 - 15,
          p[1] - 57 * scale,
          width + 30,
          31,
          8,
        );
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#a3ffec";
        ctx.textAlign = "center";
        ctx.fillText(s, p[0], p[1] - 57 * scale + 21);
      }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, []);
  return (
    <canvas
      className="field-canvas"
      ref={canvas}
      aria-label="Practice drone flight on a 40-centimetre grid"
    />
  );
}
