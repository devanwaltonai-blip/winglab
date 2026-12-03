import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Plus,
  Minus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Play,
  Search,
  X,
  Undo2,
  Ellipsis,
  Unplug,
  Link2,
  PanelRight,
  Maximize,
  BookOpen,
  TriangleAlert,
} from "lucide-react";
import { LabIcon, blockSymbol } from "./LabIcon";
import { Menu } from "./Menu";
import { NumberField, TextField } from "./Fields";
import {
  CATALOG,
  spec,
  OBJECTS,
  GESTURES,
  COLOR_TARGETS,
  type BlockType,
  type BlockSpec,
  type Group,
} from "../shared/catalog";
import { block, type Block, type ImageClass } from "../shared/project";
import {
  allStacks,
  workspaceCount,
  locateBlock,
  changeBlock,
  reorderBlock,
  moveTail,
  moveStack,
  insertBlock,
  canSnap,
  type EditorState,
  type SnapTarget,
} from "../shared/workspace";

const WIDTH = 360;
/** Height of the connector gap between blocks; the drag ghost starts with one. */
const SLOT = 8;
const GROUPS: { id: Group; name: string }[] = [
  { id: "flight", name: "Flight" },
  { id: "logic", name: "Logic" },
  { id: "vision", name: "Vision" },
  { id: "hands", name: "Hands & color" },
  { id: "sensors", name: "Sensors" },
];
export function BlockIcon({
  type,
  size = 18,
}: {
  type: BlockType;
  size?: number;
}) {
  return (
    <span className={"block-icon " + spec(type).group}>
      <LabIcon name={blockSymbol(type)} size={size} />
    </span>
  );
}
type Subject =
  | { kind: "block"; id: string }
  | { kind: "palette"; type: BlockType }
  | { kind: "hat" }
  | { kind: "pan" };
type Ghost = {
  items: Block[];
  left: number;
  top: number;
  width: number;
  hat: boolean;
  ids: Set<string>;
  source: "block" | "palette" | "hat";
};
interface DragStart {
  button: number;
  pointerId: number;
  clientX: number;
  clientY: number;
  target: EventTarget;
  currentTarget: HTMLElement;
  stopPropagation: () => void;
  keyboard?: boolean;
}
const snapKey = (s: SnapTarget) => JSON.stringify(s);
function descendants(items: Block[]): Set<string> {
  return new Set(
    items.flatMap((b) => [
      b.id,
      ...descendants(b.children),
      ...descendants(b.otherwise ?? []),
    ]),
  );
}

type Part =
  | { kind: "text"; text: string }
  | { kind: "target" }
  | { kind: "direction" }
  | { kind: "value"; unit: string; tight: boolean };
/**
 * A block reads as a sentence with slots: "Follow the {target} for {value} sec".
 * Blocks without their own phrase get name, target, value and unit in that order.
 */
function phraseParts(s: BlockSpec): Part[] {
  const phrase =
    s.phrase ??
    [
      s.name,
      s.condition ? "{target}" : "",
      s.type === "move" ? "{direction}" : "",
      s.param ? `{value} ${s.param}` : "",
    ]
      .filter(Boolean)
      .join(" ");
  const raw = phrase.split(/(\{target\}|\{value\}|\{direction\})/);
  const parts: Part[] = [];
  for (let i = 0; i < raw.length; i++) {
    const piece = raw[i];
    if (piece === "{target}") parts.push({ kind: "target" });
    else if (piece === "{direction}") parts.push({ kind: "direction" });
    else if (piece === "{value}") {
      // The word after a number is its unit and stays attached to the box.
      const next = raw[i + 1] ?? "",
        [unit = "", ...rest] = next.trim().split(" ");
      parts.push({
        kind: "value",
        unit,
        tight: next !== "" && !next.startsWith(" "),
      });
      raw[i + 1] = rest.join(" ");
    } else if (piece.trim()) parts.push({ kind: "text", text: piece.trim() });
  }
  return parts;
}

export function BlockEditor({
  state,
  classes,
  onChange,
  active,
  running,
  onUndo,
  canUndo,
  cameraCollapsed,
  onToggleCamera,
  onInteraction,
  onStarters,
  failed,
}: {
  state: EditorState;
  classes: ImageClass[];
  onChange: (state: EditorState) => void;
  active: string;
  running: boolean;
  onUndo?: () => void;
  canUndo?: boolean;
  cameraCollapsed: boolean;
  onToggleCamera: () => void;
  onInteraction?: (active: boolean) => void;
  onStarters?: () => void;
  /** The block a run stopped on, and why. */
  failed?: { id: string; message: string } | null;
}) {
  const [group, setGroup] = useState<Group>("flight"),
    [search, setSearch] = useState(""),
    [drawer, setDrawer] = useState(false),
    [insert, setInsert] = useState<SnapTarget | null>(null),
    [actions, setActions] = useState(""),
    [recent, setRecent] = useState(""),
    [anchor, setAnchor] = useState({ left: 0, top: 0 }),
    [ghost, setGhost] = useState<Ghost | null>(null),
    [snap, setSnap] = useState(""),
    [panning, setPanning] = useState(false),
    [trash, setTrash] = useState(false),
    [hint, setHint] = useState({
      text: "Drag blocks anywhere. Snap them to Run to fly.",
      n: 0,
    }),
    [zoom, setZoom] = useState(() => (window.innerWidth < 570 ? 0.72 : 1));
  // Each message is a fresh one, so the same words can show (and fade) again.
  const setMessage = (text: string) =>
    setHint((old) => ({ text, n: old.n + 1 }));
  const [bounds, setBounds] = useState({ width: 2000, height: 1500 });
  const viewport = useRef<HTMLDivElement>(null),
    library = useRef<HTMLElement>(null),
    surface = useRef<HTMLDivElement>(null),
    latest = useRef(state),
    caller = useRef<HTMLButtonElement | null>(null),
    cancelGesture = useRef<(() => void) | null>(null),
    suppressClick = useRef(0);
  latest.current = state;
  const roots = allStacks(state),
    total = workspaceCount(state);
  const canvasWidth = Math.max(
    bounds.width,
    ...roots.map((s) => s.x + WIDTH + 240),
  );
  const canvasHeight = Math.max(bounds.height, ...roots.map((s) => s.y + 240));
  useEffect(() => {
    const update = () => {
      const nodes = Array.from(
        surface.current?.querySelectorAll<HTMLElement>(".workspace-stack") ??
          [],
      );
      const width = Math.max(
          2000,
          ...nodes.map((n) => n.offsetLeft + n.offsetWidth + 240),
        ),
        height = Math.max(
          1500,
          ...nodes.map((n) => n.offsetTop + n.offsetHeight + 240),
        );
      setBounds((old) =>
        old.width === width && old.height === height ? old : { width, height },
      );
    };
    const observer = new ResizeObserver(update);
    for (const node of surface.current?.querySelectorAll(".workspace-stack") ??
      [])
      observer.observe(node);
    update();
    return () => observer.disconnect();
  }, [state.blocks, state.workspace]);

  useEffect(() => () => cancelGesture.current?.(), []);
  useEffect(() => {
    // Ctrl or Cmd with the wheel (and trackpad pinch) zooms the canvas.
    const v = viewport.current;
    if (!v) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      changeZoom(zoom * Math.exp(-e.deltaY * 0.002));
    };
    v.addEventListener("wheel", wheel, { passive: false });
    return () => v.removeEventListener("wheel", wheel);
  }, [zoom]);
  useEffect(() => {
    if (running) cancelGesture.current?.();
  }, [running]);
  useEffect(() => {
    if (!recent) return;
    const t = setTimeout(() => setRecent(""), 650);
    return () => clearTimeout(t);
  }, [recent]);
  useEffect(() => {
    const id = active || recent || failed?.id || "",
      v = viewport.current;
    if (!id || !v || ghost) return;
    const face = Array.from(
      surface.current?.querySelectorAll<HTMLElement>("[data-block-id]") ?? [],
    )
      .find((n) => n.dataset.blockId === id)
      ?.querySelector<HTMLElement>(".block-face");
    if (!face) return;
    const r = v.getBoundingClientRect(),
      b = face.getBoundingClientRect();
    if (
      b.top >= r.top + 16 &&
      b.bottom <= r.bottom - 16 &&
      b.left >= r.left &&
      b.right <= r.right
    )
      return;
    v.scrollTo({
      left: Math.max(0, v.scrollLeft + b.left - r.left - 24),
      top: Math.max(0, v.scrollTop + b.top - r.top - 24),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }, [active, recent, failed]);
  useEffect(() => {
    if (!actions) return;
    const dismiss = (e: PointerEvent) => {
      if (
        !(e.target as HTMLElement).closest(".block-actions,.block-action-menu")
      )
        setActions("");
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActions("");
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    document
      .querySelector<HTMLButtonElement>(
        ".block-action-menu button:not(:disabled)",
      )
      ?.focus();
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
      caller.current?.focus();
    };
  }, [actions]);
  function commit(next: EditorState, id = "", text = "Workspace updated.") {
    if (running || next === latest.current) return;
    onChange(next);
    setRecent(id);
    setActions("");
    setMessage(text);
  }
  function add(type: BlockType) {
    if (Date.now() < suppressClick.current || running) return;
    if (total >= 120) {
      setMessage("Your workspace has reached 120 blocks.");
      return;
    }
    const target = insert ?? {
      stack: "run",
      parent: "",
      otherwise: false,
      index: state.blocks.length,
    };
    const next = insertBlock(state, type, classes[0].id, { target });
    const ids = descendants(roots.flatMap((s) => s.blocks));
    const added = allStacks(next)
      .flatMap((s) => Array.from(descendants(s.blocks)))
      .find((id) => !ids.has(id));
    commit(next, added, "Block snapped into place.");
    setInsert(null);
    setDrawer(false);
  }
  function changeZoom(next: number) {
    const value = Math.max(0.25, Math.min(1.4, Math.round(next * 100) / 100)),
      v = viewport.current;
    if (!v || value === zoom) return;
    const x = (v.scrollLeft + v.clientWidth / 2) / zoom,
      y = (v.scrollTop + v.clientHeight / 2) / zoom;
    setZoom(value);
    requestAnimationFrame(() => {
      v.scrollLeft = x * value - v.clientWidth / 2;
      v.scrollTop = y * value - v.clientHeight / 2;
    });
  }
  function fit() {
    const v = viewport.current;
    if (!v) return;
    const boxes = Array.from(
      surface.current?.querySelectorAll<HTMLElement>(".workspace-stack") ?? [],
    ).map((el) => el.getBoundingClientRect());
    if (!boxes.length) return;
    const left = Math.min(...roots.map((s) => s.x)),
      top = Math.min(...roots.map((s) => s.y));
    const right = Math.max(
      ...roots.map((s, i) => s.x + (boxes[i]?.width ?? WIDTH * zoom) / zoom),
    );
    const bottom = Math.max(
      ...roots.map((s, i) => s.y + (boxes[i]?.height ?? 100) / zoom),
    );
    const value = Math.max(
      0.001,
      Math.floor(
        Math.min(
          1,
          (v.clientWidth - 48) / (right - left),
          (v.clientHeight - 48) / (bottom - top),
        ) * 1000,
      ) / 1000,
    );
    setZoom(value);
    requestAnimationFrame(() => {
      v.scrollLeft = Math.max(0, left * value - 24);
      v.scrollTop = Math.max(0, top * value - 24);
    });
    setMessage("Everything is in view.");
  }
  function keyboardStart(
    e: React.KeyboardEvent<HTMLElement>,
    subject: Subject,
  ) {
    if (e.target !== e.currentTarget || cancelGesture.current) return;
    if (
      (e.key === "Delete" || e.key === "Backspace") &&
      subject.kind === "block" &&
      !running
    ) {
      e.preventDefault();
      commit(
        changeBlock(latest.current, subject.id, () => null),
        "",
        "Block removed. Undo brings it back.",
      );
      return;
    }
    if (e.key !== " ") return;
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    begin(
      {
        button: 0,
        pointerId: -1,
        clientX: r.left + 28 * zoom,
        clientY: r.top + 28 * zoom,
        target: e.currentTarget,
        currentTarget: e.currentTarget,
        stopPropagation: () => e.stopPropagation(),
        keyboard: true,
      },
      subject,
    );
  }
  function begin(e: DragStart, subject: Subject) {
    if (
      (running && subject.kind !== "pan") ||
      e.button !== 0 ||
      cancelGesture.current
    )
      return;
    if (
      subject.kind === "block" &&
      (e.target as HTMLElement).closest("button,input,select,label")
    )
      return;
    if (
      subject.kind === "pan" &&
      (e.target as HTMLElement).closest(".workspace-stack,.canvas-dock")
    )
      return;
    e.stopPropagation();
    const v = viewport.current;
    if (!v) return;
    const initial = latest.current,
      from =
        subject.kind === "block" ? locateBlock(initial, subject.id) : undefined;
    const items = from
      ? from.list.slice(from.index)
      : subject.kind === "palette"
        ? [block(subject.type, { label: classes[0].id })]
        : initial.blocks;
    if (subject.kind === "palette" && workspaceCount(initial) >= 120) {
      setMessage("Your workspace has reached 120 blocks.");
      return;
    }
    const element =
      subject.kind === "hat"
        ? (e.currentTarget as HTMLElement).closest<HTMLElement>(
            ".workspace-stack",
          )
        : (e.currentTarget as HTMLElement);
    const rect = element?.getBoundingClientRect();
    if (!rect) return;
    const pointerId = e.pointerId,
      x0 = e.clientX,
      y0 = e.clientY,
      scroll0 = { x: v.scrollLeft, y: v.scrollTop };
    const grab = {
      x:
        subject.kind === "palette" ? 36 * zoom : x0 - rect.left,
      y:
        subject.kind === "palette"
          ? (SLOT + 22) * zoom
          : y0 - rect.top + (subject.kind === "block" ? SLOT * zoom : 0),
    };
    const width = subject.kind === "palette" ? WIDTH : rect.width / zoom,
      ids = descendants(items);
    let moved = false,
      last = { x: x0, y: y0 },
      selected: SnapTarget | null = null,
      raf = 0;
    // Dragging blocks back onto the library puts them away.
    const overLibrary = () => {
      const r = library.current?.getBoundingClientRect();
      return (
        !!r &&
        r.width > 0 &&
        last.x >= r.left &&
        last.x <= r.right &&
        last.y >= r.top &&
        last.y <= r.bottom
      );
    };
    const update = () => {
      if (subject.kind === "pan") return;
      const left = last.x - grab.x,
        top = last.y - grab.y;
      let preview = { left, top, width };
      selected = null;
      let distance = Infinity;
      if (subject.kind !== "hat")
        for (const slot of surface.current?.querySelectorAll<HTMLElement>(
          "[data-snap]",
        ) ?? []) {
          const target = JSON.parse(slot.dataset.snap!) as SnapTarget;
          if (!canSnap(initial, items, target)) continue;
          if (
            from &&
            target.stack === from.stack &&
            target.parent === from.parent &&
            target.otherwise === from.otherwise &&
            target.index > from.index
          )
            continue;
          const r = slot.getBoundingClientRect(),
            dx = left + 32 * zoom - (r.left + 32 * zoom),
            dy = top - (r.top + r.height / 2),
            score = dx * dx + dy * dy;
          if (
            Math.abs(dx) <= 70 * zoom &&
            Math.abs(dy) <= 45 * zoom &&
            score < distance
          ) {
            selected = target;
            distance = score;
            preview = { left: r.left, top: r.top, width: r.width / zoom };
          }
        }
      const bin = subject.kind === "block" && overLibrary();
      if (bin) selected = null;
      setTrash(bin);
      setSnap(selected ? snapKey(selected) : "");
      setGhost({
        items,
        ...(bin ? { left, top, width } : preview),
        hat: subject.kind === "hat",
        ids,
        source: subject.kind,
      });
    };
    const autoPan = () => {
      if (!moved || subject.kind === "pan") return;
      const r = v.getBoundingClientRect();
      if (
        last.x >= r.left &&
        last.x <= r.right &&
        last.y >= r.top &&
        last.y <= r.bottom
      ) {
        const dx = last.x < r.left + 32 ? -12 : last.x > r.right - 32 ? 12 : 0,
          dy = last.y < r.top + 32 ? -12 : last.y > r.bottom - 32 ? 12 : 0;
        if (dx || dy) {
          v.scrollLeft += dx;
          v.scrollTop += dy;
          update();
        }
      }
      raf = requestAnimationFrame(autoPan);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", cancel);
      cancelAnimationFrame(raf);
      cancelGesture.current = null;
      setGhost(null);
      setSnap("");
      setTrash(false);
      setPanning(false);
      onInteraction?.(false);
    };
    const cancel = () => {
      cleanup();
      if (moved) setMessage("Move cancelled.");
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
      if (!e.keyboard) return;
      if (
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
      ) {
        event.preventDefault();
        const r = v.getBoundingClientRect(),
          step = (event.shiftKey ? 60 : 24) * zoom;
        last = {
          x: Math.max(
            r.left + 18,
            Math.min(
              r.right - 18,
              last.x +
                (event.key === "ArrowRight"
                  ? step
                  : event.key === "ArrowLeft"
                    ? -step
                    : 0),
            ),
          ),
          y: Math.max(
            r.top + 18,
            Math.min(
              r.bottom - 18,
              last.y +
                (event.key === "ArrowDown"
                  ? step
                  : event.key === "ArrowUp"
                    ? -step
                    : 0),
            ),
          ),
        };
        update();
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        up({ pointerId, clientX: last.x, clientY: last.y });
      } else if (event.key === "Tab" && subject.kind !== "hat") {
        event.preventDefault();
        const r = v.getBoundingClientRect();
        const options = Array.from(
          surface.current?.querySelectorAll<HTMLElement>("[data-snap]") ?? [],
        ).filter((slot) => {
          const t = JSON.parse(slot.dataset.snap!) as SnapTarget,
            b = slot.getBoundingClientRect();
          return (
            canSnap(initial, items, t) &&
            !(
              from &&
              t.stack === from.stack &&
              t.parent === from.parent &&
              t.otherwise === from.otherwise &&
              t.index > from.index
            ) &&
            b.top >= r.top + 12 &&
            b.bottom <= r.bottom - 12 &&
            b.left >= r.left &&
            b.right <= r.right
          );
        });
        const index = options.findIndex(
          (slot) => slot.dataset.snap === (selected ? snapKey(selected) : ""),
        );
        const next =
          options[
            (index + (event.shiftKey ? -1 : 1) + options.length) %
              options.length
          ];
        if (next) {
          const b = next.getBoundingClientRect();
          last = { x: b.left + grab.x, y: b.top + b.height / 2 + grab.y };
          update();
        }
      }
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      last = { x: event.clientX, y: event.clientY };
      if (!moved && Math.hypot(last.x - x0, last.y - y0) < 6) return;
      event.preventDefault();
      if (!moved) {
        moved = true;
        onInteraction?.(true);
        setActions("");
        setDrawer(false);
        window.getSelection()?.removeAllRanges();
        if (subject.kind === "pan") setPanning(true);
        else raf = requestAnimationFrame(autoPan);
      }
      if (subject.kind === "pan") {
        v.scrollLeft = scroll0.x - (last.x - x0);
        v.scrollTop = scroll0.y - (last.y - y0);
      } else update();
    };
    const up = (event: {
      pointerId: number;
      clientX: number;
      clientY: number;
    }) => {
      if (event.pointerId !== pointerId) return;
      if (!moved) {
        cleanup();
        return;
      }
      suppressClick.current = Date.now() + 350;
      if (subject.kind === "pan") {
        cleanup();
        return;
      }
      last = { x: event.clientX, y: event.clientY };
      update();
      if (subject.kind === "block" && overLibrary()) {
        const lifted = moveTail(initial, subject.id, {
          position: { x: 16, y: 16 },
        });
        commit(
          {
            ...lifted,
            workspace: {
              ...lifted.workspace,
              stacks: lifted.workspace.stacks.filter(
                (stack) => stack.blocks[0]?.id !== subject.id,
              ),
            },
          },
          "",
          ids.size === 1
            ? "Block removed. Undo brings it back."
            : `${ids.size} blocks removed. Undo brings them back.`,
        );
        cleanup();
        return;
      }
      const r = v.getBoundingClientRect(),
        inside =
          last.x >= r.left &&
          last.x <= r.right &&
          last.y >= r.top &&
          last.y <= r.bottom;
      if (inside) {
        const position = {
          x: (last.x - grab.x - r.left + v.scrollLeft) / zoom,
          y: (last.y - grab.y - r.top + v.scrollTop) / zoom,
        };
        const placement = selected ? { target: selected } : { position };
        const next =
          subject.kind === "hat"
            ? moveStack(initial, "run", position)
            : subject.kind === "block"
              ? moveTail(initial, subject.id, placement)
              : insertBlock(initial, subject.type, classes[0].id, placement);
        const before = descendants(allStacks(initial).flatMap((s) => s.blocks));
        const id =
          subject.kind === "block"
            ? subject.id
            : subject.kind === "palette"
              ? allStacks(next)
                  .flatMap((s) => Array.from(descendants(s.blocks)))
                  .find((id) => !before.has(id))
              : "";
        commit(
          next,
          id,
          selected
            ? "Snapped. These blocks are connected."
            : subject.kind === "hat"
              ? "Run stack moved."
              : "Loose stack placed. Connect it to Run when you’re ready.",
        );
      } else setMessage("Move cancelled. Drop inside the workspace.");
      cleanup();
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", key);
    cancelGesture.current = cancel;
    if (e.keyboard) {
      window.addEventListener("pointerdown", cancel);
      moved = true;
      onInteraction?.(true);
      setActions("");
      setMessage(
        "Stack picked up. Arrows move; Tab chooses a snap; Enter drops; Escape cancels.",
      );
      update();
    }
  }
  function join(target: SnapTarget, empty = false, preview = false) {
    if (preview) return <div className="snap-slot" key={snapKey(target)} />;
    return (
      <div
        key={snapKey(target)}
        data-snap={snapKey(target)}
        className={`snap-slot ${empty ? "empty-slot" : ""} ${snap === snapKey(target) ? "magnetic" : ""}`}
      >
        <span>{empty ? "Drop blocks here" : "Snap here"}</span>
      </div>
    );
  }
  function sequence(
    list: Block[],
    root: string,
    parent = "",
    otherwise = false,
    depth = 0,
    preview = false,
  ): React.ReactNode {
    return (
      <>
        {join(
          { stack: root, parent, otherwise, index: 0 },
          !list.length,
          preview,
        )}
        {list.map((b, index) => {
          const s = spec(b.type),
            location = locateBlock(state, b.id);
          const options =
            s.condition === "custom"
              ? classes.map((c) => [c.id, c.name])
              : s.condition === "object"
                ? OBJECTS.map((o) => [o, o])
                : s.condition === "gesture"
                  ? GESTURES
                  : s.condition === "color"
                    ? COLOR_TARGETS.map((c) => [c, c])
                    : [];
          const update = (patch: Partial<Block>) =>
            commit(changeBlock(state, b.id, (item) => ({ ...item, ...patch })));
          return (
            <React.Fragment key={b.id}>
              <div
                data-block-id={preview ? undefined : b.id}
                className={`code-block ${s.group} ${active === b.id ? "executing" : ""} ${recent === b.id ? "just-snapped" : ""} ${!preview && failed?.id === b.id ? "failed" : ""} ${!preview && ghost?.ids.has(b.id) ? "is-lifted" : ""}`}
              >
                <div
                  className="block-face"
                  tabIndex={preview || running ? undefined : 0}
                  role={preview ? undefined : "group"}
                  aria-label={preview ? undefined : "Drag stack from " + s.name}
                  aria-roledescription={preview ? undefined : "draggable stack"}
                  onKeyDown={
                    preview
                      ? undefined
                      : (e) => keyboardStart(e, { kind: "block", id: b.id })
                  }
                  onPointerDown={
                    preview
                      ? undefined
                      : (e) => begin(e, { kind: "block", id: b.id })
                  }
                >
                  <BlockIcon type={b.type} />
                  <div className="block-words">
                    {phraseParts(s).map((part, i) =>
                      part.kind === "text" ? (
                        i === 0 ? (
                          <b key={i}>{part.text}</b>
                        ) : (
                          <span className="block-word" key={i}>
                            {part.text}
                          </span>
                        )
                      ) : part.kind === "target" ? (
                        s.condition === "text" ? (
                          <TextField
                            key={i}
                            className="note-input"
                            label="Flight note"
                            value={b.label}
                            maxLength={120}
                            disabled={running || preview}
                            onCommit={(label) => update({ label })}
                          />
                        ) : (
                          <select
                            key={i}
                            aria-label={s.name + " target"}
                            value={b.label}
                            disabled={running || preview}
                            onChange={(e) => update({ label: e.target.value })}
                          >
                            {options.map(([id, name]) => (
                              <option key={id} value={id}>
                                {name}
                              </option>
                            ))}
                          </select>
                        )
                      ) : part.kind === "direction" ? (
                        <select
                          key={i}
                          aria-label="Flight direction"
                          value={b.direction}
                          disabled={running || preview}
                          onChange={(e) => update({ direction: e.target.value })}
                        >
                          {["forward", "back", "left", "right", "up", "down"].map(
                            (d) => (
                              <option key={d}>{d}</option>
                            ),
                          )}
                        </select>
                      ) : (
                        <label
                          className={
                            "block-value " + (part.tight ? "tight" : "")
                          }
                          key={i}
                        >
                          <NumberField
                            label={s.name + " value"}
                            min={s.min ?? 1}
                            max={s.max ?? 10}
                            value={b.value}
                            disabled={running || preview}
                            onCommit={(value) => update({ value })}
                          />
                          {part.unit && <span>{part.unit}</span>}
                        </label>
                      ),
                    )}
                  </div>
                  {preview && (
                    <div className="block-actions ghost-actions">
                      <span className="block-menu-trigger">
                        <Ellipsis size={18} />
                      </span>
                    </div>
                  )}
                  {!preview && (
                    <div className="block-actions">
                      <button
                        className="block-menu-trigger"
                        aria-label={"Actions for " + s.name}
                        aria-expanded={actions === b.id}
                        disabled={running}
                        onClick={(e) => {
                          caller.current = e.currentTarget;
                          const r = e.currentTarget.getBoundingClientRect(),
                            bottom =
                              document
                                .querySelector(".launch-bar")
                                ?.getBoundingClientRect().top ?? innerHeight;
                          setAnchor({
                            left: Math.max(
                              12,
                              Math.min(r.right - 216, innerWidth - 228),
                            ),
                            top: Math.max(
                              12,
                              Math.min(r.bottom + 6, bottom - 232),
                            ),
                          });
                          setActions(actions === b.id ? "" : b.id);
                        }}
                      >
                        <Ellipsis size={18} />
                      </button>
                      {actions === b.id &&
                        createPortal(
                          <div
                            className="block-action-menu workspace-action-menu menu-popover"
                            style={{ position: "fixed", ...anchor }}
                            role="group"
                            aria-label={s.name + " actions"}
                          >
                            <button
                              disabled={index === 0}
                              onClick={() =>
                                commit(reorderBlock(state, b.id, -1), b.id)
                              }
                            >
                              <ChevronUp size={16} /> Move up
                            </button>
                            <button
                              disabled={index === list.length - 1}
                              onClick={() =>
                                commit(reorderBlock(state, b.id, 1), b.id)
                              }
                            >
                              <ChevronDown size={16} /> Move down
                            </button>
                            <button
                              onClick={() => {
                                const r = allStacks(state).find(
                                  (r) => r.id === root,
                                )!;
                                commit(
                                  moveTail(state, b.id, {
                                    position: {
                                      x: r.x + WIDTH + 60,
                                      y: r.y + 60,
                                    },
                                  }),
                                  b.id,
                                  "Detached. Drag it anywhere.",
                                );
                              }}
                            >
                              <Unplug size={16} /> Detach from here
                            </button>
                            {location?.stack !== "run" && (
                              <button
                                onClick={() =>
                                  commit(
                                    moveTail(state, b.id, {
                                      target: {
                                        stack: "run",
                                        parent: "",
                                        otherwise: false,
                                        index: state.blocks.length,
                                      },
                                    }),
                                    b.id,
                                    "Connected to Run.",
                                  )
                                }
                              >
                                <Link2 size={16} /> Attach to Run
                              </button>
                            )}
                            <hr />
                            <button
                              className="remove-action destructive"
                              onClick={() =>
                                commit(
                                  changeBlock(state, b.id, () => null),
                                  "",
                                  "Block removed. Undo brings it back.",
                                )
                              }
                            >
                              <Trash2 size={16} /> Remove block
                            </button>
                          </div>,
                          document.body,
                        )}
                    </div>
                  )}
                </div>
                {!preview && failed?.id === b.id && (
                  <p className="block-error" role="alert">
                    <TriangleAlert size={14} />
                    {failed.message}
                  </p>
                )}
                {s.container && (
                  <>
                    <div className="block-nest">
                      {sequence(
                        b.children,
                        root,
                        b.id,
                        false,
                        depth + 1,
                        preview,
                      )}
                      {!preview && (
                        <button
                          className={
                            "nest-add " +
                            (insert?.parent === b.id && !insert.otherwise
                              ? "chosen"
                              : "")
                          }
                          disabled={running || depth >= 3}
                          onClick={() => {
                            setInsert({
                              stack: root,
                              parent: b.id,
                              otherwise: false,
                              index: b.children.length,
                            });
                            setDrawer(true);
                          }}
                        >
                          <Plus size={14} /> Add inside
                        </button>
                      )}
                    </div>
                    {s.otherwise && (
                      <>
                        <div className="otherwise-label">Otherwise</div>
                        <div className="block-nest">
                          {sequence(
                            b.otherwise ?? [],
                            root,
                            b.id,
                            true,
                            depth + 1,
                            preview,
                          )}
                          {!preview && (
                            <button
                              className={
                                "nest-add " +
                                (insert?.parent === b.id && insert.otherwise
                                  ? "chosen"
                                  : "")
                              }
                              disabled={running || depth >= 3}
                              onClick={() => {
                                setInsert({
                                  stack: root,
                                  parent: b.id,
                                  otherwise: true,
                                  index: b.otherwise?.length ?? 0,
                                });
                                setDrawer(true);
                              }}
                            >
                              <Plus size={14} /> Add inside
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
              {join(
                { stack: root, parent, otherwise, index: index + 1 },
                false,
                preview,
              )}
            </React.Fragment>
          );
        })}
      </>
    );
  }
  const palette = CATALOG.filter(
    (s) =>
      !s.hidden &&
      (search
        ? s.name.toLowerCase().includes(search.toLowerCase()) ||
          s.hint.toLowerCase().includes(search.toLowerCase())
        : s.group === group),
  );
  const clear = () =>
    commit(
      { blocks: [], workspace: { ...state.workspace, stacks: [] } },
      "",
      "Workspace cleared. Undo brings it back.",
    );
  return (
    <section
      className={`code-editor scratch-editor ${drawer ? "drawer-open" : ""} ${ghost ? "is-dragging" : ""}`}
    >
      <aside
        className={`block-library panel ${ghost?.source === "block" ? "bin-ready" : ""} ${trash ? "bin-over" : ""}`}
        ref={library}
      >
        <div className="library-bin" aria-hidden="true">
          <Trash2 size={22} />
          <span>Drop here to remove</span>
        </div>
        <div className="panel-head library-title">
          <h2 className="panel-title">Blocks</h2>
          <button
            className="drawer-close icon-button quiet"
            aria-label="Close block library"
            onClick={() => setDrawer(false)}
          >
            <X size={18} />
          </button>
        </div>
        <label className="search-field block-search">
          <Search size={15} />
          <input
            aria-label="Search blocks"
            placeholder="Search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              aria-label="Clear search"
              onClick={() => setSearch("")}
              type="button"
            >
              <X size={13} strokeWidth={3} />
            </button>
          )}
        </label>
        <div className="category-tabs" role="group" aria-label="Block category">
          {GROUPS.map((g) => (
            <button
              key={g.id}
              className={group === g.id && !search ? "selected " + g.id : g.id}
              aria-pressed={group === g.id && !search}
              onClick={() => {
                setGroup(g.id);
                setSearch("");
              }}
            >
              <i />
              {g.name}
            </button>
          ))}
        </div>
        {insert && (
          <div className="insertion-mode">
            <span>Pick a block to put inside.</span>
            <button
              aria-label="Cancel insertion"
              onClick={() => setInsert(null)}
            >
              Cancel
            </button>
          </div>
        )}
        <div className="palette">
          {palette.map((s) => (
            <button
              key={s.type}
              className={"palette-block " + s.group}
              disabled={running}
              aria-label={s.name}
              title={s.hint}
              onPointerDown={(e) => begin(e, { kind: "palette", type: s.type })}
              onKeyDown={(e) =>
                keyboardStart(e, { kind: "palette", type: s.type })
              }
              onClick={() => add(s.type)}
            >
              <BlockIcon type={s.type} />
              <span className="palette-words">
                <strong className="palette-label">{s.name}</strong>
                <small>{s.hint}</small>
              </span>
              <Plus size={16} />
            </button>
          ))}
          {!palette.length && (
            <p className="empty-copy">No blocks match “{search}”.</p>
          )}
        </div>
      </aside>
      <div className="program scratch-program panel">
        <div className="workspace-toolbar">
          <button
            className="library-open quiet-button"
            onClick={() => setDrawer(!drawer)}
          >
            <Plus size={16} /> Blocks
          </button>
          <h2 className="panel-title workspace-title">
            Program
            <small>
              {total} {total === 1 ? "block" : "blocks"}
            </small>
          </h2>
          <div className="workspace-tools">
            {onStarters && (
              <button
                className="quiet-button starters-button"
                disabled={running}
                onClick={onStarters}
                title="Load a ready-made program to change"
              >
                <BookOpen size={16} />
                <span>Starters</span>
              </button>
            )}
            <button
              className="icon-button quiet"
              aria-label="Undo block edit"
              title="Undo"
              disabled={running || !canUndo}
              onClick={onUndo}
            >
              <Undo2 size={18} />
            </button>
            <Menu
              label="Workspace options"
              className="workspace-options"
              triggerClassName="icon-button quiet"
              trigger={<Ellipsis size={18} />}
            >
              <button data-close onClick={fit}>
                <Maximize size={16} /> Fit everything in view
              </button>
              <hr />
              <button
                data-close
                className="destructive"
                disabled={running || !total}
                onClick={clear}
              >
                <Trash2 size={16} /> Clear workspace
              </button>
            </Menu>
            <button
              className={
                "icon-button quiet camera-toggle " +
                (cameraCollapsed ? "" : "active")
              }
              aria-label={
                cameraCollapsed ? "Show simulator panel" : "Hide simulator panel"
              }
              title={cameraCollapsed ? "Show simulator" : "Hide simulator"}
              aria-expanded={!cameraCollapsed}
              onClick={onToggleCamera}
            >
              <PanelRight size={18} />
            </button>
          </div>
        </div>
        <div
          className={`scratch-viewport ${panning ? "panning" : ""}`}
          ref={viewport}
          onPointerDown={(e) => begin(e, { kind: "pan" })}
          onScroll={() => setActions("")}
          aria-label="Block workspace. Drag empty space to pan."
        >
          <div
            className="scratch-space"
            style={{ width: canvasWidth * zoom, height: canvasHeight * zoom }}
          >
            <div
              className="scratch-canvas"
              ref={surface}
              style={{
                width: canvasWidth,
                height: canvasHeight,
                transform: `scale(${zoom})`,
              }}
            >
              {roots.map((root) => (
                <div
                  key={root.id}
                  data-stack-id={root.id}
                  className={`workspace-stack ${root.id === "run" ? "run-stack" : "loose-stack"}`}
                  style={{ left: root.x, top: root.y, width: WIDTH }}
                >
                  {root.id === "run" && (
                    <div
                      className={"event-hat " + (ghost?.hat ? "is-lifted" : "")}
                      tabIndex={running ? undefined : 0}
                      role="button"
                      aria-label="Drag Run stack"
                      onKeyDown={(e) => keyboardStart(e, { kind: "hat" })}
                      onPointerDown={(e) => begin(e, { kind: "hat" })}
                    >
                      <span className="block-icon run">
                        <Play size={15} fill="currentColor" />
                      </span>
                      <b>When I press Run</b>
                    </div>
                  )}
                  {sequence(root.blocks, root.id)}
                  {root.id !== "run" && (
                    <span className="loose-stack-label">
                      <Unplug size={13} /> Not connected to Run
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="canvas-dock">
          <div className="workspace-status" role="status">
            <span
              key={hint.n}
              className={"workspace-message " + (ghost ? "holding" : "")}
            >
              {hint.text}
            </span>
          </div>
          <div className="workspace-zoom" role="group" aria-label="Zoom">
            <button
              aria-label="Zoom out workspace"
              onClick={() => changeZoom(zoom - 0.1)}
              disabled={zoom <= 0.25}
            >
              <Minus size={16} />
            </button>
            <button
              className="zoom-value"
              aria-label="Reset zoom to 100%"
              title="Reset zoom"
              onClick={() => changeZoom(1)}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              aria-label="Zoom in workspace"
              onClick={() => changeZoom(zoom + 0.1)}
              disabled={zoom >= 1.4}
            >
              <Plus size={16} />
            </button>
            <button
              aria-label="Fit stacks into view"
              title="Fit everything in view"
              onClick={fit}
            >
              <Maximize size={15} />
            </button>
          </div>
        </div>
      </div>
      {ghost &&
        createPortal(
          <div
            className="workspace-ghost"
            style={{
              left: ghost.left,
              top: ghost.top,
              width: ghost.width,
              transform: `scale(${zoom})`,
            }}
            aria-hidden="true"
          >
            {ghost.hat && (
              <div className="event-hat">
                <span className="block-icon run">
                  <Play size={15} fill="currentColor" />
                </span>
                <b>When I press Run</b>
              </div>
            )}
            {sequence(ghost.items, "ghost", "", false, 0, true)}
          </div>,
          document.body,
        )}
    </section>
  );
}
