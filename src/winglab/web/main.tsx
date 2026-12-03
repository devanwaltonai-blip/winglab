import React, { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Wifi,
  WifiOff,
  Play,
  Square,
  Video,
  Download,
  FolderOpen,
  FilePlus2,
  CircleHelp,
  X,
  Check,
  PlaneLanding,
  Gamepad2,
  Loader2,
  ChevronDown,
  ChevronRight,
  BookOpen,
  Activity,
  ImagePlus,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
  PanelRightClose,
  ArrowRight,
} from "lucide-react";
import Silk from "./vendor/Silk";
import { Menu } from "./Menu";
import {
  block,
  newProject,
  parseProject,
  uid,
  COLORS,
  type Project,
  type Block,
  type TrainingPoint,
} from "../shared/project";
import { CATALOG, spec, OBJECTS, GESTURES } from "../shared/catalog";
import {
  emptyVision,
  trackingVelocity,
  type VisionSnapshot,
} from "../shared/detection";
import { executeProgram } from "../shared/runtime";
import {
  editorState,
  workspaceCount,
  type EditorState,
} from "../shared/workspace";
import { loadProject, saveProject } from "./storage";
import { features, thumbnail, loadVision } from "./vision";
import { trainClassifier, classify } from "./training";
import { detect, loadObjects, loadGestures } from "./detectors";
import { DroneBridge } from "./bridge";
import { Field, initialFlight, type Flight } from "./Field";
import type { SimulatorFrame } from "./FlightScene";
import {
  courseCollision,
  courseDetections,
  emptyCourse,
  type Course,
} from "../shared/course";
import { BlockEditor } from "./Blocks";
import { LabIcon, type LabSymbol } from "./LabIcon";
import { SamplesPanel, TrainingPanel, OutputBars } from "./Teaching";
import { PresetsPanel, ReadingsPanel, type Enabled } from "./VisionPanels";
import "./styles.css";
import "./surfaces.css";
import "./workspace.css";

type Page = "teach" | "vision" | "code";
const EMPTY_COURSE = emptyCourse();
const initialPage = (
  ["teach", "vision", "code"].includes(
    new URLSearchParams(location.search).get("tab") ?? "",
  )
    ? new URLSearchParams(location.search).get("tab")
    : "code"
) as Page;
const requestedPane = new URLSearchParams(location.search).get("pane") ?? "";
const initialPane = (initialPage === "code"
  ? ["editor", "stage"]
  : ["samples", "stage", "train"]
).includes(requestedPane)
  ? requestedPane
  : initialPage === "code"
    ? "editor"
    : "samples";
type Modal =
  | "connect"
  | "arm"
  | "starters"
  | "project"
  | "flight"
  | "help"
  | "new"
  | "log"
  | null;
const HAND_LINES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
];
function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(Error("Stopped"));
      return;
    }
    const stop = () => {
      clearTimeout(timer);
      reject(Error("Stopped"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}
function exportFile(project: Project) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(project)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download =
    (project.name || "winglab").replace(/[^a-z0-9-]/gi, "-") + ".winglab.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function remap(list: Block[], removed: string, fallback: string): Block[] {
  return list.map((b) => ({
    ...b,
    label:
      spec(b.type).condition === "custom" && b.label === removed
        ? fallback
        : b.label,
    children: remap(b.children, removed, fallback),
    ...(b.otherwise
      ? { otherwise: remap(b.otherwise, removed, fallback) }
      : {}),
  }));
}
/** A fresh project opens with a program that flies on the first press of Run. */
function starterProject(): Project {
  return {
    ...newProject(),
    blocks: [
      block("takeoff"),
      block("repeat", {
        value: 4,
        children: [block("forward"), block("turn")],
      }),
      block("land"),
    ],
  };
}
/**
 * Everything a program's blocks look for, keyed the way detections are
 * ("object:person", "custom:class-1"), with the kind of seeing as the value.
 */
function programTargets(list: Block[], found = new Map<string, string>()) {
  for (const b of list) {
    const kind = spec(b.type).condition;
    if (kind && kind !== "text") found.set(kind + ":" + b.label, kind);
    programTargets(b.children, found);
    programTargets(b.otherwise ?? [], found);
  }
  return found;
}
interface Toast {
  text: string;
  tone?: "error";
  action?: { label: string; run: () => void };
}
const RUN_KEYS = /Mac|iPhone|iPad/.test(navigator.platform)
  ? "⌘ Return"
  : "Ctrl+Enter";
function Logo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path
        d="m7 13 17 27 17-27-17 9Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M7 13 24 6l17 7M24 6v16"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
      />
      <circle cx="24" cy="22" r="4" fill="currentColor" />
    </svg>
  );
}

function App() {
  const [cameraCollapsed, setCameraCollapsed] = useState(() => {
    // The simulator sits beside the blocks when there is room for both.
    const roomy = window.innerWidth >= 1180;
    try {
      const saved = localStorage.getItem("winglab.cameraCollapsed");
      return saved === null ? !roomy : saved !== "false";
    } catch {
      return !roomy;
    }
  });
  const [workspaceDragging, setWorkspaceDragging] = useState(false);
  function toggleCameraPanel() {
    const next = !cameraCollapsed;
    setCameraCollapsed(next);
    try {
      localStorage.setItem("winglab.cameraCollapsed", String(next));
    } catch {}
    if (matchMedia("(max-width:1100px)").matches)
      setFocus(next ? "editor" : "stage");
  }
  const [connectionStep, setConnectionStep] = useState(""),
    [connectionError, setConnectionError] = useState("");
  const [project, setProject] = useState<Project>(starterProject),
    [loaded, setLoaded] = useState(false),
    [saved, setSaved] = useState("Opening project…");
  const [page, setPage] = useState<Page>(initialPage),
    [focus, setFocus] = useState(initialPane),
    [mode, setMode] = useState<"practice" | "tello">("practice"),
    [view, setView] = useState<"field" | "camera">(
      initialPage === "code" ? "field" : "camera",
    ),
    [source, setSource] = useState<"webcam" | "drone" | "simulator">("webcam");
  const [courseCollisionMessage, setCourseCollisionMessage] = useState("");
  const [courseHistory, setCourseHistory] = useState<Course[]>([]);
  const simulatorFrame = useRef<SimulatorFrame | null>(null),
    simulatorPreview = useRef<HTMLCanvasElement>(null),
    simulatorMirrors = useRef(new Set<HTMLCanvasElement>());
  const mirrorSimulator = (el: HTMLCanvasElement | null) => {
    if (el) simulatorMirrors.current.add(el);
  };
  function receiveSimulatorFrame(frame: SimulatorFrame) {
    simulatorFrame.current = frame;
    for (const preview of [
      simulatorPreview.current,
      ...simulatorMirrors.current,
    ]) {
      if (!preview) continue;
      if (!preview.isConnected) {
        simulatorMirrors.current.delete(preview);
        continue;
      }
      if (preview.width !== 480 || preview.height !== 360) {
        preview.width = 480;
        preview.height = 360;
      }
      preview.getContext("2d")?.drawImage(frame.canvas, 0, 0);
    }
  }
  const [flight, setFlight] = useState<Flight>(initialFlight),
    [running, setRunning] = useState(false),
    [active, setActive] = useState(""),
    [busy, setBusy] = useState(""),
    [training, setTraining] = useState(false),
    [points, setPoints] = useState<TrainingPoint[]>([]),
    [epochs, setEpochs] = useState(50);
  const [enabled, setEnabled] = useState<Enabled>({
      objects: false,
      gestures: false,
      colors: true,
    }),
    [loading, setLoading] = useState(""),
    [vision, setVision] = useState<VisionSnapshot>(emptyVision),
    [scores, setScores] = useState<{ id: string; score: number }[]>([]),
    [testImage, setTestImage] = useState("");
  const [cameraOn, setCameraOn] = useState(false),
    [connected, setConnected] = useState(false),
    [connecting, setConnecting] = useState(false),
    [telemetry, setTelemetry] = useState<Record<string, number>>({}),
    [modal, setModal] = useState<Modal>(null),
    [checks, setChecks] = useState([false, false, false]),
    [toast, setToast] = useState<Toast | null>(null),
    [failed, setFailed] = useState<{ id: string; message: string } | null>(
      null,
    ),
    [capturing, setCapturing] = useState(""),
    [recorder, setRecorder] = useState(""),
    [engineReady, setEngineReady] = useState(false),
    [runTip, setRunTip] = useState(() => {
      try {
        return localStorage.getItem("winglab.flown") !== "true";
      } catch {
        return false;
      }
    }),
    [demo, setDemo] = useState(""),
    [manual, setManual] = useState(false),
    [history, setHistory] = useState<EditorState[]>([]),
    [notes, setNotes] = useState<string[]>(["Ready to fly."]),
    [reduced, setReduced] = useState(false);
  const video = useRef<HTMLVideoElement>(null),
    preview = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream | null>(null),
    imagesInput = useRef<HTMLInputElement>(null),
    projectInput = useRef<HTMLInputElement>(null),
    testInput = useRef<HTMLInputElement>(null),
    uploadClass = useRef(""),
    bridge = useRef<DroneBridge | null>(null),
    controller = useRef<AbortController | null>(null),
    trainingController = useRef<AbortController | null>(null),
    work = useRef(false),
    holdStop = useRef(false),
    runShortcut = useRef<() => void>(() => {}),
    pendingRun = useRef<{ program: Block[]; hold: boolean } | null>(null),
    stable = useRef(
      new Map<string, { since: number; at: number; score: number }>(),
    ),
    speed = useRef(30),
    armedAt = useRef(0);
  const now = useRef({
    project,
    mode,
    source,
    flight,
    vision,
    enabled,
    cameraOn,
    testImage,
    demo,
    connected,
    telemetry,
  });
  now.current = {
    project,
    mode,
    source,
    flight,
    vision,
    enabled,
    cameraOn,
    testImage,
    demo,
    connected,
    telemetry,
  };
  const locked = !!busy || training || running || flight.airborne;
  const note = (text: string) => setNotes((n) => [text, ...n].slice(0, 80));
  const notify = (text: string, extra: Omit<Toast, "text"> = {}) =>
    setToast({ text, ...extra });
  const fail = (text: string) => notify(text, { tone: "error" });
  const dismissRunTip = () => {
    setRunTip(false);
    try {
      localStorage.setItem("winglab.flown", "true");
    } catch {}
  };
  // A camera preview that mounts later still gets the live stream.
  const attachStream = (el: HTMLVideoElement | null) => {
    if (el && stream.current && el.srcObject !== stream.current) {
      el.srcObject = stream.current;
      void el.play().catch(() => {});
    }
  };
  const updateFlight = (f: Flight) => {
    now.current.flight = f;
    setFlight(f);
  };
  const changePage = (p: Page) => {
    window.history.replaceState(null, "", "?tab=" + p);
    setPage(p);
    setFocus(p === "code" ? "editor" : "samples");
    if (p === "teach" || p === "vision") setView("camera");
  };
  useEffect(() => {
    loadProject()
      .then((p) => {
        if (p) {
          setProject(p);
          if (p.course?.items.length) setSource("simulator");
        }
      })
      .catch(() =>
        fail("Local storage is unavailable. Save a copy to keep your work."),
      )
      .finally(() => setLoaded(true));
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const motion = () => setReduced(media.matches);
    motion();
    media.addEventListener("change", motion);
    return () => media.removeEventListener("change", motion);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    setSaved("Saving…");
    let cancelled = false;
    saveProject(project)
      .then(() => {
        if (!cancelled) setSaved("Saved on this device");
      })
      .catch(() => {
        if (!cancelled) setSaved("Export to save your work");
      });
    return () => {
      cancelled = true;
    };
  }, [project, loaded]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(
      () => setToast(null),
      toast.action ? 9000 : 6500,
    );
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (cameraOn)
      for (const el of [video.current, preview.current])
        if (el) {
          el.srcObject = stream.current;
          void el.play().catch(() => {});
        }
  }, [cameraOn, view, page, focus]);
  function clearPredictions() {
    setScores([]);
    setVision(emptyVision());
    stable.current.clear();
  }
  function stop(message = "Stopped. Landing requested.") {
    controller.current?.abort();
    controller.current = null;
    if (now.current.mode === "tello") {
      bridge.current?.send({ type: "rc", rc: [0, 0, 0, 0] });
      bridge.current?.send({ type: "command", action: "land" });
    }
    setRunning(false);
    setActive("");
    updateFlight({ ...now.current.flight, z: 0, airborne: false });
    note(message);
  }
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) {
        work.current = false;
        if (controller.current || now.current.flight.airborne)
          stop("Workspace hidden. Landing requested.");
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModal(null);
        trainingController.current?.abort();
        if (controller.current || now.current.flight.airborne) stop();
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === "Enter" &&
        !document.querySelector(".modal-backdrop")
      ) {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        // Let a field that was being edited save before the program starts.
        setTimeout(() => runShortcut.current(), 0);
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === "z" &&
        !(e.target as HTMLElement).closest("input,select,textarea")
      ) {
        e.preventDefault();
        undo();
      }
    };
    const leaving = () =>
      bridge.current?.send({ type: "command", action: "land" });
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("keydown", key);
    window.addEventListener("pagehide", leaving);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pagehide", leaving);
    };
  }, [history]);
  async function enableCamera() {
    try {
      if (!isSecureContext)
        throw Error("Use localhost or HTTPS for camera access.");
      stream.current?.getTracks().forEach((t) => t.stop());
      const media = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      stream.current = media;
      if (video.current) {
        video.current.srcObject = media;
        await video.current.play();
      }
      setCameraOn(true);
      setSource("webcam");
      now.current.source = "webcam";
      now.current.cameraOn = true;
      setView("camera");
      setTestImage("");
      clearPredictions();
      return true;
    } catch (e) {
      fail(
        "Camera: " + (e as Error).message + " You can upload images instead.",
      );
      return false;
    }
  }
  function cameraOff() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setCameraOn(false);
    now.current.cameraOn = false;
    clearPredictions();
  }
  async function frame() {
    if (now.current.source === "simulator") {
      if (now.current.mode !== "practice")
        throw Error(
          "The simulator camera is only available in Simulator mode.",
        );
      const latest = simulatorFrame.current;
      if (!latest || Date.now() - latest.at > 1500)
        throw Error(
          "Waiting for the simulator camera. Open the Simulator view to start it.",
        );
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 360;
      canvas.getContext("2d")!.drawImage(latest.canvas, 0, 0);
      return {
        canvas,
        at: latest.at,
        course: latest.course,
        pose: latest.flight,
      };
    }
    let image: HTMLVideoElement | HTMLImageElement,
      at = Date.now();
    if (now.current.source === "drone") {
      if (!now.current.connected)
        throw Error("Connect a Tello to use its camera.");
      const response = await fetch("http://127.0.0.1:8787/frame", {
        cache: "no-store",
      });
      if (
        !response.ok ||
        !response.headers.get("content-type")?.includes("image/jpeg")
      )
        throw Error("Waiting for a fresh Tello video frame.");
      at = Date.now() - Number(response.headers.get("X-Frame-Age") || 0);
      const url = URL.createObjectURL(await response.blob());
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        image = img;
      } finally {
        URL.revokeObjectURL(url);
      }
    } else {
      if (!video.current || video.current.readyState < 2)
        throw Error("Turn on a camera first.");
      image = video.current;
    }
    const width =
        image instanceof HTMLVideoElement ? image.videoWidth : image.width,
      height =
        image instanceof HTMLVideoElement ? image.videoHeight : image.height,
      canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = Math.round((480 * height) / width);
    canvas
      .getContext("2d")!
      .drawImage(image, 0, 0, canvas.width, canvas.height);
    return { canvas, at, course: undefined, pose: undefined };
  }
  function publish(
    snapshot: VisionSnapshot,
    predictions: { id: string; score: number }[],
  ) {
    setVision(snapshot);
    setScores(predictions);
    const entries = [
        ...snapshot.detections.map((d) => ({ key: d.key, score: d.score })),
        ...predictions.map((p) => ({ key: "custom:" + p.id, score: p.score })),
      ],
      next = new Map<string, { since: number; at: number; score: number }>();
    const bestEntries = new Map<string, { key: string; score: number }>();
    for (const entry of entries)
      if (entry.score > (bestEntries.get(entry.key)?.score ?? -1))
        bestEntries.set(entry.key, entry);
    for (const entry of bestEntries.values()) {
      const old = stable.current.get(entry.key),
        good = entry.score * 100 >= now.current.project.threshold;
      next.set(entry.key, {
        score: entry.score,
        at: snapshot.at,
        since:
          good &&
          old &&
          old.score * 100 >= now.current.project.threshold &&
          snapshot.at - old.at < 1600
            ? old.since
            : snapshot.at,
      });
    }
    stable.current = next;
  }
  useEffect(() => {
    let cancelled = false,
      timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      if (
        !cancelled &&
        !work.current &&
        !training &&
        !testImage &&
        ((source === "webcam" && cameraOn) ||
          (source === "drone" && connected) ||
          (source === "simulator" && now.current.mode === "practice"))
      ) {
        try {
          const { canvas, at, course, pose } = await frame(),
            start = performance.now(),
            detections =
              source === "simulator"
                ? [
                    ...courseDetections(
                      course ?? EMPTY_COURSE,
                      pose ?? now.current.flight,
                    ),
                    ...(enabled.gestures
                      ? await detect(canvas, {
                          objects: false,
                          colors: false,
                          gestures: true,
                        })
                      : []),
                  ]
                : await detect(canvas, enabled),
            p = now.current.project,
            results =
              p.trained && p.head
                ? await classify(await features(canvas), p.head)
                : [];
          if (!cancelled)
            publish(
              {
                at,
                source,
                detections,
                width: canvas.width,
                height: canvas.height,
                ms: performance.now() - start,
              },
              results,
            );
        } catch {
          if (!cancelled) {
            setVision(emptyVision());
            stable.current.clear();
          }
        }
      }
      if (!cancelled) timer = setTimeout(loop, 160);
    };
    void loop();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    source,
    cameraOn,
    connected,
    enabled,
    project.head,
    project.trained,
    training,
    testImage,
    mode,
    project.course,
  ]);
  async function toggleDetector(name: keyof Enabled) {
    if (locked || loading) return;
    if (enabled[name]) {
      setEnabled((e) => ({ ...e, [name]: false }));
      clearPredictions();
      return;
    }
    setLoading(name);
    try {
      if (name === "objects") await loadObjects();
      if (name === "gestures") await loadGestures();
      setEnabled((e) => ({ ...e, [name]: true }));
      notify(
        name === "objects"
          ? "Object detector ready. Show it a person or everyday object."
          : name === "gestures"
            ? "Hand gestures ready. Try an open palm."
            : "Color tracker enabled.",
      );
    } catch (e) {
      fail("Detector could not load: " + (e as Error).message);
    } finally {
      setLoading("");
    }
  }
  async function capture(id: string, count: number, hold = false) {
    if (locked || work.current) return;
    if (now.current.source === "webcam" && !now.current.cameraOn) {
      if (!(await enableCamera())) return;
    }
    work.current = true;
    setBusy(hold ? "Recording. Release to stop…" : "Recording a sample…");
    if (hold) setCapturing(id);
    try {
      await loadVision();
      for (let i = 0; i < count && work.current; i++) {
        if (
          (now.current.project.classes.find((c) => c.id === id)?.examples
            .length ?? 80) >= 80
        )
          break;
        const { canvas } = await frame(),
          example = {
            id: uid(),
            image: thumbnail(canvas),
            features: await features(canvas),
          };
        setProject((p) => ({
          ...p,
          trained: false,
          head: undefined,
          classes: p.classes.map((c) =>
            c.id === id
              ? { ...c, examples: [...c.examples, example].slice(0, 80) }
              : c,
          ),
        }));
        // A held button always takes at least one picture.
        if (hold && holdStop.current) break;
        if (count > 1) await new Promise((r) => setTimeout(r, 220));
      }
      clearPredictions();
    } catch (e) {
      console.error("Winglab operation", e);
      fail((e as Error).message);
    } finally {
      work.current = false;
      setBusy("");
      setCapturing("");
    }
  }
  // Load and warm the vision engine before the first recording needs it, so
  // holding the button starts taking pictures at once.
  const warming = useRef(false);
  function warmVision() {
    if (engineReady || warming.current) return;
    warming.current = true;
    loadVision()
      .then(async () => {
        const blank = document.createElement("canvas");
        blank.width = blank.height = 224;
        await features(blank);
      })
      // If it cannot load, recording reports why when it is tried.
      .catch(() => {})
      .finally(() => {
        warming.current = false;
        setEngineReady(true);
      });
  }
  useEffect(() => {
    if (page === "teach") warmVision();
  }, [page]);
  // Teach: each class opens the camera inside its own card to record samples.
  async function openRecorder(id: string) {
    if (locked) return;
    setRecorder(id);
    if (
      now.current.source === "webcam" &&
      !now.current.cameraOn &&
      !(await enableCamera())
    )
      setRecorder("");
  }
  function closeRecorder() {
    setRecorder("");
    // With no trained model to preview, nothing else is using the webcam.
    if (
      now.current.source === "webcam" &&
      now.current.cameraOn &&
      !now.current.project.trained
    )
      cameraOff();
  }
  async function upload(files: FileList | null) {
    if (!files || locked || work.current) return;
    const id = uploadClass.current,
      remaining =
        80 - (project.classes.find((c) => c.id === id)?.examples.length ?? 80);
    work.current = true;
    setBusy("Learning visual features from your images…");
    setPoints([]);
    try {
      await loadVision();
      let n = 0;
      for (const file of Array.from(files).slice(0, remaining)) {
        if (!file.type.startsWith("image/") || file.size > 15e6) continue;
        const url = URL.createObjectURL(file);
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          const example = {
            id: uid(),
            image: thumbnail(image),
            features: await features(image),
          };
          setProject((p) => ({
            ...p,
            trained: false,
            head: undefined,
            classes: p.classes.map((c) =>
              c.id === id ? { ...c, examples: [...c.examples, example] } : c,
            ),
          }));
          n++;
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      clearPredictions();
      notify(`${n} images added. Try different backgrounds and angles.`);
    } catch (e) {
      console.error("Winglab operation", e);
      fail((e as Error).message);
    } finally {
      work.current = false;
      setBusy("");
      if (imagesInput.current) imagesInput.current.value = "";
    }
  }
  async function train() {
    if (locked) return;
    const ctl = new AbortController();
    trainingController.current = ctl;
    work.current = true;
    setTraining(true);
    setPoints([]);
    try {
      // Paint the cancellable training state before compiling the first GPU step.
      await new Promise((r) => setTimeout(r, 0));
      await loadVision();
      const head = await trainClassifier(
        project.classes,
        epochs,
        (p) => setPoints((list) => [...list, p]),
        ctl.signal,
      );
      setProject((p) => ({ ...p, head, trained: true }));
      clearPredictions();
      setFocus("stage");
      notify("Model trained. Try it in Preview, then use it in Code.");
      note(
        `Neural model trained: ${epochs} epochs, ${head.validationSamples} validation images.`,
      );
    } catch (e) {
      console.error("Winglab operation", e);
      fail((e as Error).message);
    } finally {
      trainingController.current = null;
      work.current = false;
      setTraining(false);
    }
  }
  async function testFile(file?: File) {
    if (!file || locked) return;
    work.current = true;
    setBusy("Testing this image…");
    try {
      const url = URL.createObjectURL(file);
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = 480;
        canvas.height = Math.round((480 * image.height) / image.width);
        canvas
          .getContext("2d")!
          .drawImage(image, 0, 0, canvas.width, canvas.height);
        const predictions =
            project.trained && project.head
              ? await classify(await features(canvas), project.head)
              : [],
          detections = await detect(canvas, enabled);
        setTestImage(canvas.toDataURL("image/jpeg", 0.85));
        setView("camera");
        setFocus("stage");
        publish(
          {
            at: Date.now(),
            source: "file",
            detections,
            width: canvas.width,
            height: canvas.height,
            ms: 0,
          },
          predictions,
        );
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      console.error("Winglab operation", e);
      fail((e as Error).message);
    } finally {
      work.current = false;
      setBusy("");
      if (testInput.current) testInput.current.value = "";
    }
  }
  /**
   * Changing the examples outdates the model, so it is cleared. Edits that
   * throw work away offer an Undo that brings back the examples and the model.
   */
  function mutateClasses(edit: (p: Project) => Project, undone?: string) {
    const before = now.current.project,
      history = points;
    let after: Project | undefined;
    setPoints([]);
    setProject(
      (p) => (after = { ...edit(p), trained: false, head: undefined }),
    );
    clearPredictions();
    if (undone)
      notify(undone, {
        action: {
          label: "Undo",
          run: () => {
            setProject((p) => ({
              ...p,
              classes: before.classes,
              head: before.head,
              trained: before.trained,
              // Put block targets back too, unless the blocks changed since.
              ...(after &&
              p.blocks === after.blocks &&
              p.workspace === after.workspace
                ? { blocks: before.blocks, workspace: before.workspace }
                : {}),
            }));
            setPoints(history);
            clearPredictions();
          },
        },
      });
  }
  function changeBlocks(blocks: Block[]) {
    return changeWorkspace({ ...editorState(project), blocks });
  }
  function changeCourse(course: Course) {
    if (locked || mode !== "practice") return;
    setCourseHistory((h) => [...h.slice(-19), project.course ?? EMPTY_COURSE]);
    setProject((p) => ({ ...p, course }));
    setCourseCollisionMessage("");
    clearPredictions();
  }
  function undoCourse() {
    if (locked || mode !== "practice" || !courseHistory.length) return;
    setProject((p) => ({
      ...p,
      course: courseHistory[courseHistory.length - 1],
    }));
    setCourseHistory((h) => h.slice(0, -1));
    setCourseCollisionMessage("");
    clearPredictions();
  }
  function changeWorkspace(next: EditorState) {
    if (locked) return false;
    if (workspaceCount(next) > 120) {
      notify("Keep the workspace within 120 blocks, including loose stacks.");
      return false;
    }
    setHistory((h) => [...h.slice(-24), editorState(project)]);
    setProject((p) => ({ ...p, ...next }));
    setFailed(null);
    return true;
  }
  function undo() {
    if (now.current.flight.airborne || controller.current || !history.length)
      return;
    setProject((p) => ({ ...p, ...history[history.length - 1] }));
    setHistory((h) => h.slice(0, -1));
    setFailed(null);
  }
  function condition(b: Block) {
    const s = spec(b.type),
      state = now.current;
    if (b.type === "ifBattery")
      return (
        (state.mode === "tello" ? (state.telemetry.bat ?? 100) : 100) < b.value
      );
    if (b.type === "ifAltitude")
      return (
        (state.mode === "tello" ? (state.telemetry.h ?? 0) : state.flight.z) >
        b.value
      );
    const kind =
        s.condition === "object"
          ? "object"
          : s.condition === "gesture"
            ? "gesture"
            : s.condition === "color"
              ? "color"
              : "custom",
      key = kind + ":" + b.label;
    if (state.mode === "practice" && state.demo) return state.demo === key;
    if (
      state.testImage ||
      state.vision.source === "file" ||
      (state.mode === "tello" &&
        (state.source === "simulator" || state.vision.source === "simulator"))
    )
      return false;
    const signal = stable.current.get(key);
    if (
      !signal ||
      Date.now() - signal.at > 1500 ||
      signal.score * 100 < state.project.threshold ||
      signal.at - signal.since < 600
    )
      return false;
    if (b.type === "ifTargetLeft" || b.type === "ifTargetRight") {
      const box = state.vision.detections.find((d) => d.key === key)?.box;
      if (!box) return false;
      return b.type === "ifTargetLeft"
        ? box[0] + box[2] / 2 < 0.4
        : box[0] + box[2] / 2 > 0.6;
    }
    return true;
  }
  async function prepare(program: Block[], signal: AbortSignal) {
    const all: Block[] = [];
    const collect = (list: Block[]) =>
      list.forEach((b) => {
        all.push(b);
        collect(b.children);
        collect(b.otherwise ?? []);
      });
    collect(program);
    const conditions = all.map((b) => spec(b.type).condition),
      mock = now.current.mode === "practice" && !!now.current.demo,
      courseCamera =
        now.current.mode === "practice" && now.current.source === "simulator";
    if (now.current.mode === "tello" && now.current.source === "simulator")
      throw Error(
        "Choose the computer camera or Tello camera before real flight.",
      );
    if (
      conditions.includes("custom") &&
      !mock &&
      (!now.current.project.trained || !now.current.project.head)
    )
      throw Error(
        "This program uses your own model. Train it in Teach first, or choose something for the simulator to pretend it sees.",
      );
    const requiresCamera = conditions.some((c) =>
      ["custom", "object", "gesture", "color"].includes(c ?? ""),
    );
    if (
      requiresCamera &&
      !mock &&
      now.current.source === "webcam" &&
      !now.current.cameraOn
    ) {
      if (!(await enableCamera()))
        throw Error(
          "This program needs the camera. Allow camera access, or choose something for the simulator to pretend it sees.",
        );
      setView(now.current.mode === "tello" ? "camera" : "field");
    }
    if (courseCamera && requiresCamera && !mock) {
      const until = Date.now() + 2500;
      while (
        !simulatorFrame.current ||
        Date.now() - simulatorFrame.current.at > 700
      ) {
        if (Date.now() > until)
          throw Error(
            "The simulator camera needs 3D support, which this device doesn’t have.",
          );
        await pause(80, signal);
      }
    }
    if (!mock) {
      if (conditions.includes("object") && !courseCamera) {
        setLoading("objects");
        await loadObjects();
        setEnabled((e) => ({ ...e, objects: true }));
      }
      if (conditions.includes("gesture")) {
        setLoading("gestures");
        await loadGestures();
        setEnabled((e) => ({ ...e, gestures: true }));
      }
      if (conditions.includes("color"))
        setEnabled((e) => ({ ...e, colors: true }));
    }
    setLoading("");
    if (signal.aborted) throw Error("Stopped");
  }
  async function photo() {
    const { canvas } = await frame();
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/jpeg", 0.9);
    a.download = "winglab-photo.jpg";
    a.click();
    note("Photo saved to this computer.");
  }
  async function run(program = project.blocks, hold = false) {
    if (controller.current || busy || training) return;
    if (!program.length) {
      notify("Add a few blocks first.");
      return;
    }
    if (!hold && now.current.flight.airborne) {
      notify("Land before starting another full program.");
      return;
    }
    const ctl = new AbortController();
    controller.current = ctl;
    let reached = "";
    setRunning(true);
    setFailed(null);
    dismissRunTip();
    if (!hold) setPage("code");
    setTestImage("");
    const isReal = now.current.mode === "tello";
    setCourseCollisionMessage("");
    setFocus("stage");
    setCameraCollapsed(false);
    setView(isReal ? "camera" : "field");
    if (!hold) updateFlight(initialFlight());
    const signal = ctl.signal;
    const advance = (next: Flight) => {
      if (!isReal) {
        if (Math.abs(next.x) > 300 || Math.abs(next.y) > 280)
          throw Error(
            "That would leave the arena. Shorten the path or turn back.",
          );
        const hit = courseCollision(
          now.current.project.course ?? emptyCourse(),
          now.current.flight,
          next,
        );
        if (hit) {
          const text = `Course collision: ${hit.name}. Simulator stopped.`;
          setCourseCollisionMessage(text);
          throw Error(text);
        }
      }
      updateFlight(next);
    };
    let limit: ReturnType<typeof setTimeout> | undefined;
    const animate = async (next: Flight, duration: number) => {
      const prev = now.current.flight,
        t0 = performance.now();
      while (performance.now() - t0 < duration) {
        if (signal.aborted) throw Error("Stopped");
        const k = Math.min(1, (performance.now() - t0) / duration),
          e = k * k * (3 - 2 * k);
        advance({
          ...next,
          x: prev.x + (next.x - prev.x) * e,
          y: prev.y + (next.y - prev.y) * e,
          z: prev.z + (next.z - prev.z) * e,
          yaw: prev.yaw + (next.yaw - prev.yaw) * e,
        });
        await pause(25, signal);
      }
      advance(next);
    };
    const command = async (b: Block) => {
      if (signal.aborted) throw Error("Stopped");
      const move = ["forward", "back", "left", "right", "up", "down"].includes(
          b.type,
        ),
        action = move ? "move" : b.type,
        direction = move ? b.type : b.direction;
      let f = now.current.flight;
      if (b.type === "takeoff" && f.airborne)
        throw Error("Already airborne. Put one Take off at the start.");
      if (!f.airborne && !["takeoff", "land", "speed"].includes(b.type))
        throw Error("Add Take off before movement.");
      let next = { ...f, trail: [...f.trail].slice(-300) };
      if (b.type === "takeoff") {
        next.airborne = true;
        next.z = 80;
      }
      if (b.type === "land") {
        next.airborne = false;
        next.z = 0;
      }
      if (b.type === "turn" || b.type === "turnLeft")
        next.yaw += b.value * (b.type === "turnLeft" ? -1 : 1);
      if (b.type === "speed") speed.current = b.value;
      if (b.type === "move" || move) {
        if (direction === "up" || direction === "down") {
          next.z = f.z + b.value * (direction === "up" ? 1 : -1);
          if (next.z < 20 || next.z > 200)
            throw Error("Keep altitude between 20 and 200 cm.");
        } else {
          const a =
            ((f.yaw +
              ({ forward: 0, right: 90, back: 180, left: 270 }[direction] ??
                0)) *
              Math.PI) /
            180;
          next.x += Math.sin(a) * b.value;
          next.y -= Math.cos(a) * b.value;
          if (Math.abs(next.x) > 300 || Math.abs(next.y) > 280)
            throw Error(
              "That would leave the arena. Shorten the path or turn back.",
            );
          next.trail.push({ x: next.x, y: next.y });
        }
      }
      if (isReal)
        await bridge.current!.request({
          type: "command",
          action,
          value: b.value,
          direction,
        });
      if (signal.aborted) throw Error("Stopped");
      note(
        spec(b.type).name +
          (spec(b.type).param ? " " + b.value + " " + spec(b.type).param : ""),
      );
      await animate(
        next,
        isReal || reduced
          ? 70
          : move
            ? Math.min(1800, Math.max(400, (b.value / speed.current) * 650))
            : 650,
      );
      if (b.type === "hover") await pause(b.value * 1000, signal);
    };
    const track = async (b: Block) => {
      if (!now.current.flight.airborne)
        throw Error("Take off before tracking.");
      if (isReal && now.current.source !== "drone")
        throw Error("Target following needs the Tello camera.");
      let error = 0,
        lost = Date.now(),
        seen = false;
      const until = Date.now() + b.value * 1000;
      try {
        while (Date.now() < until) {
          if (signal.aborted) throw Error("Stopped");
          const v = now.current.vision,
            target = v.detections
              .filter(
                (d) =>
                  d.key === "object:" + b.label &&
                  d.box &&
                  d.score * 100 >= now.current.project.threshold,
              )
              .sort((a, b) => b.score - a.score)[0],
            age = Date.now() - v.at,
            result = trackingVelocity(
              v.source === "file" ? undefined : target,
              age,
              b.type === "trackTarget",
              error,
            );
          error = result.error;
          if (target && age <= 700) {
            lost = Date.now();
            seen = true;
          }
          if (Date.now() - lost > 2000)
            throw Error("Target lost. Hovering and ending the flight.");
          if (isReal) bridge.current!.send({ type: "rc", rc: result.rc });
          else {
            const f = now.current.flight,
              angle = (f.yaw * Math.PI) / 180,
              dy = result.rc[1] * 0.1;
            advance({
              ...f,
              yaw: f.yaw + result.rc[3] * 0.1,
              z: Math.min(200, Math.max(20, f.z + result.rc[2] * 0.1)),
              x: f.x + Math.sin(angle) * dy,
              y: f.y - Math.cos(angle) * dy,
            });
          }
          await pause(100, signal);
        }
        if (!seen) throw Error("No live target to follow.");
      } finally {
        if (isReal) bridge.current?.send({ type: "rc", rc: [0, 0, 0, 0] });
      }
      await pause(200, signal);
    };
    try {
      await prepare(program, signal);
      if (isReal && !now.current.connected)
        throw Error("Connect your Tello first.");
      if (isReal && !now.current.flight.airborne) {
        await bridge.current!.request({ type: "arm" });
        armedAt.current = Date.now();
      }
      limit = setTimeout(
        () => stop("90-second flight limit. Landing requested."),
        Math.max(
          1000,
          90000 - (hold && armedAt.current ? Date.now() - armedAt.current : 0),
        ),
      );
      note(
        isReal ? "REAL TELLO · flight started." : "SIMULATOR · flight started.",
      );
      await executeProgram(program, {
        signal,
        active: (id) => {
          if (id) reached = id;
          setActive(id);
        },
        condition,
        command,
        pause: (ms) => pause(ms, signal),
        note,
        threshold: (n) => setProject((p) => ({ ...p, threshold: n })),
        photo,
        track,
      });
      if (!hold && now.current.flight.airborne) await command(block("land"));
      note(hold ? "Manual control ready." : "Program complete. Landed.");
    } catch (e) {
      if (!signal.aborted) {
        if (!(e as Error).message.startsWith("Course collision:"))
          console.error("Winglab operation", e);
        fail((e as Error).message);
        note((e as Error).message);
        if (!hold && reached)
          setFailed({ id: reached, message: (e as Error).message });
        if (isReal) bridge.current?.send({ type: "command", action: "land" });
        updateFlight({ ...now.current.flight, z: 0, airborne: false });
      }
    } finally {
      if (limit) clearTimeout(limit);
      setLoading("");
      if (controller.current === ctl) {
        controller.current = null;
        setRunning(false);
        setActive("");
        if (isReal && !now.current.flight.airborne)
          bridge.current?.send({ type: "disarm" });
      }
    }
  }
  function requestRun(program = project.blocks, hold = false) {
    if (mode === "tello") {
      if (!connected) {
        setModal("connect");
        return;
      }
      pendingRun.current = { program, hold };
      setChecks([false, false, false]);
      setModal("arm");
    } else void run(program, hold);
  }
  function pilot(type: Block["type"]) {
    if (type === "land") {
      stop();
      return;
    }
    if (type === "takeoff") {
      requestRun([block("takeoff")], true);
      return;
    }
    if (!flight.airborne) {
      notify("Take off first.");
      return;
    }
    void run(
      [
        block(type, {
          value:
            type === "turn" || type === "turnLeft"
              ? 30
              : type === "hover"
                ? 1
                : 20,
        }),
      ],
      true,
    );
  }
  async function connect() {
    setConnecting(true);
    setConnectionError("");
    try {
      if (!bridge.current)
        bridge.current = new DroneBridge((data) => {
          if (data.type === "connected") {
            setCameraCollapsed(false);
            setConnected(true);
            now.current.connected = true;
            setConnecting(false);
            setMode("tello");
            setSource("drone");
            setView("camera");
            setFocus("stage");
            setTestImage("");
            setDemo("");
            setTelemetry(data.telemetry);
            setModal(null);
            clearPredictions();
            note("Tello connected. Battery " + data.telemetry.bat + "%.");
          }
          if (data.type === "telemetry") setTelemetry(data.telemetry);
          if (data.type === "connecting") setConnectionStep(data.message);
          if (data.type === "closed") {
            setConnected(false);
            setConnecting(false);
            if (controller.current || now.current.flight.airborne)
              stop("Tello connection lost. Landing requested.");
          }
          if (data.type === "notice") {
            note(data.message);
            if (controller.current || now.current.flight.airborne)
              stop(data.message);
          }
          if (data.type === "result" && !data.ok && data.error) {
            setConnecting(false);
            setConnectionError(
              data.error.includes("timed out")
                ? "Tello isn’t answering yet. Make sure this computer is joined to TELLO Wi-Fi, close other drone apps, then retry."
                : data.error,
            );
          }
        });
      await bridge.current.open(setConnectionStep);
      setConnectionStep("Looking for Tello on Wi-Fi…");
      bridge.current.send({ type: "connect" });
    } catch (e) {
      setConnecting(false);
      console.error("Winglab operation", e);
      setConnectionError((e as Error).message);
    }
  }
  function switchMode(next: "practice" | "tello") {
    if (flight.airborne || running) return;
    if (next === "tello" && !connected) {
      setModal("connect");
      return;
    }
    setMode(next);
    setDemo("");
    setTestImage("");
    clearPredictions();
    updateFlight(initialFlight());
    if (next === "tello") {
      setSource("drone");
      setView("camera");
    } else setView("field");
  }
  async function importProject(file?: File) {
    if (!file) return;
    if (file.size > 32e6) {
      notify("Use a project smaller than 32 MB.");
      return;
    }
    try {
      const opened = parseProject(JSON.parse(await file.text()));
      setProject(opened);
      if (mode === "practice")
        setSource(opened.course?.items.length ? "simulator" : "webcam");
      setCourseHistory([]);
      setPoints([]);
      setHistory([]);
      setFailed(null);
      setDemo("");
      setTestImage("");
      clearPredictions();
      notify("Project opened with its images, model and blocks.");
    } catch (e) {
      console.error("Winglab operation", e);
      fail((e as Error).message);
    } finally {
      if (projectInput.current) projectInput.current.value = "";
    }
  }
  function starter(id: string) {
    const first = project.classes[0].id;
    const starters: Record<string, Block[]> = {
      square: [
        block("takeoff"),
        block("repeat", {
          value: 4,
          children: [block("forward"), block("turn")],
        }),
        block("land"),
      ],
      model: [
        block("takeoff"),
        block("until", { label: first }),
        block("forward"),
        block("land"),
      ],
      gesture: [
        block("takeoff"),
        block("untilGesture", { label: "Open_Palm" }),
        block("land"),
      ],
      objects: [
        block("takeoff"),
        block("untilObject", { label: "bottle" }),
        block("snapshot"),
        block("land"),
      ],
      colors: [
        block("takeoff"),
        block("untilColor", { label: "red" }),
        block("turn"),
        block("land"),
      ],
      follow: [
        block("takeoff"),
        block("untilObject", { label: "person" }),
        block("trackTarget", { label: "person", value: 5 }),
        block("land"),
      ],
    };
    if (!changeBlocks(starters[id])) return;
    changePage("code");
    setModal(null);
    notify("Starter loaded. Press Run to try it, then make it yours.");
  }
  const best = scores[0],
    signalName =
      mode === "practice" && demo
        ? ((demo.startsWith("custom:")
            ? project.classes.find((c) => "custom:" + c.id === demo)?.name
            : demo.split(":")[1]) ?? "")
        : best && best.score * 100 >= project.threshold
          ? (project.classes.find((c) => c.id === best.id)?.name ?? "")
          : "";
  const targets = programTargets(project.blocks),
    // What the program is looking for matters more than whatever else is in view.
    topDetection = vision.detections
      .filter((d) => d.score * 100 >= project.threshold)
      .sort(
        (a, b) =>
          Number(targets.has(b.key)) - Number(targets.has(a.key)) ||
          b.score - a.score,
      )[0],
    labelOf = (d: typeof topDetection) =>
      !d
        ? ""
        : d.kind === "gesture"
          ? (GESTURES.find((g) => g[0] === d.label)?.[1] ?? d.label)
          : d.label,
    sureClass = best && best.score * 100 >= project.threshold ? best : null,
    wantedDetection =
      topDetection && targets.has(topDetection.key) ? topDetection : null,
    wantedClass =
      sureClass && targets.has("custom:" + sureClass.id) ? sureClass : null,
    classLabel = (id: string) =>
      project.classes.find((c) => c.id === id)?.name ?? "",
    seeing = (
      mode === "practice" && demo
        ? signalName
        : wantedDetection
          ? labelOf(wantedDetection)
          : wantedClass
            ? classLabel(wantedClass.id)
            : sureClass
              ? classLabel(sureClass.id)
              : labelOf(topDetection)
    ).replaceAll("_", " "),
    // True when what is in view is something the program is waiting for.
    found =
      !!seeing &&
      (targets.size === 0 ||
        (mode === "practice" && !!demo) ||
        !!wantedDetection ||
        !!wantedClass);
  const kinds = new Set(targets.values()),
    pretending = mode === "practice" && !!demo,
    needsModel = kinds.has("custom") && !project.trained && !pretending,
    showSignal = mode === "practice" && (kinds.size > 0 || !!demo),
    showModes = connected || mode === "tello",
    liveCamera =
      !testImage &&
      ((source === "webcam" && cameraOn) || (source === "drone" && connected)),
    showLaunch =
      page === "code" || running || flight.airborne || mode === "tello",
    showViewSwitch =
      page === "code" || (source === "simulator" && mode === "practice"),
    stageView = showViewSwitch ? view : "camera",
    stageExtras =
      page === "code" ||
      source !== "webcam" ||
      mode === "tello" ||
      flight.airborne,
    status =
      busy ||
      (training && "Training your model…") ||
      (loading && "Loading " + loading + "…") ||
      saved,
    working = !!busy || !!loading || training || saved === "Saving…";
  const mobileTabs =
    page === "code"
      ? [
          ["editor", "Blocks"],
          ["stage", "Flight"],
        ]
      : page === "teach"
        ? [
            ["samples", "Classes"],
            ["train", "Training"],
            ["stage", "Preview"],
          ]
        : [
            ["samples", "Detectors"],
            ["stage", "Camera"],
            ["train", "Seeing now"],
          ];
  // Only what this program looks for is worth pretending to see.
  const targetName = (key: string) => {
    const kind = key.slice(0, key.indexOf(":")),
      label = key.slice(key.indexOf(":") + 1),
      name =
        kind === "custom"
          ? (project.classes.find((c) => c.id === label)?.name ?? "A class")
          : kind === "gesture"
            ? (GESTURES.find((g) => g[0] === label)?.[1] ?? label)
            : label;
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
  const signalOptions = (
    <>
      <option value="">Nothing · use the camera</option>
      {[...targets.keys(), ...(demo && !targets.has(demo) ? [demo] : [])].map(
        (key) => (
          <option key={key} value={key}>
            {targetName(key)}
          </option>
        ),
      )}
    </>
  );
  // The camera thumbnail says what the program wants, then whether it sees it.
  const wanted = [...targets.keys()].slice(0, 2).map(targetName).join(", ");
  runShortcut.current = () => requestRun();
  const message = toast && (
    <>
      {toast.tone === "error" && <TriangleAlert size={16} />}
      <span>{toast.text}</span>
      {toast.action && (
        <button
          className="toast-action"
          onClick={() => {
            toast.action!.run();
            setToast(null);
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button
        className="icon-button quiet"
        aria-label="Dismiss message"
        onClick={() => setToast(null)}
      >
        <X size={16} />
      </button>
    </>
  );
  const resetFlight = () => {
    if (running || flight.airborne || mode === "tello") return;
    setCourseCollisionMessage("");
    updateFlight(initialFlight());
  };
  const readings = (
    <ReadingsPanel
      project={project}
      scores={scores}
      vision={vision}
      onThreshold={(threshold) => setProject((p) => ({ ...p, threshold }))}
      onTest={() => testInput.current?.click()}
      onClearTest={() => {
        setTestImage("");
        clearPredictions();
      }}
      testImage={testImage}
      busy={locked}
    />
  );
  const pilotButton = (
    type: Block["type"],
    label: string,
    symbol: LabSymbol,
  ) => (
    <button
      key={type}
      aria-label={"Pilot " + label}
      title={label}
      disabled={running || !!busy || !flight.airborne}
      onClick={() => pilot(type)}
    >
      <LabIcon name={symbol} size={18} />
    </button>
  );
  const stageSwitch = (
    <div
      className="segmented small stage-switch"
      role="group"
      aria-label="What the panel shows"
    >
      <button
        className={stageView === "field" ? "active" : ""}
        aria-pressed={stageView === "field"}
        onClick={() => setView("field")}
      >
        {mode === "tello" ? "Flight path" : "Simulator"}
      </button>
      <button
        className={stageView === "camera" ? "active" : ""}
        aria-pressed={stageView === "camera"}
        onClick={() => setView("camera")}
      >
        Camera
      </button>
    </div>
  );
  // One camera menu everywhere. Preview can also take an image file.
  const sourceMenu = (file = false) => (
    <select
      className="quiet-select"
      aria-label="Camera source"
      value={file && testImage ? "file" : source}
      disabled={locked}
      onChange={(e) => {
        if (e.target.value === "file") {
          testInput.current?.click();
          return;
        }
        const next = e.target.value as typeof source;
        setSource(next);
        setTestImage("");
        clearPredictions();
        if (next === "webcam" && !cameraOn) void enableCamera();
      }}
    >
      <option value="webcam">Webcam</option>
      <option value="drone" disabled={!connected}>
        Tello camera
      </option>
      <option value="simulator" disabled={mode !== "practice"}>
        Simulator camera
      </option>
      {file && <option value="file">Image file…</option>}
    </select>
  );
  // The live picture from whichever camera is selected, or null when it is off.
  const liveView = () =>
    source === "simulator" && mode === "practice" ? (
      <canvas ref={mirrorSimulator} aria-label="Simulated drone camera" />
    ) : source === "drone" && connected ? (
      <img
        crossOrigin="anonymous"
        src="http://127.0.0.1:8787/video"
        alt="Live Tello camera"
      />
    ) : cameraOn ? (
      <video autoPlay playsInline muted ref={attachStream} />
    ) : null;
  const stageBody = (
      <div className="camera-stage">
        <div
          className={`sandbox-container ${stageView === "field" ? "" : "concealed"}`}
          aria-hidden={stageView !== "field"}
        >
          <Field
            flight={flight}
            signal={mode === "practice" && demo ? signalName : ""}
            running={running || flight.airborne}
            course={project.course ?? EMPTY_COURSE}
            locked={locked || mode !== "practice"}
            paused={training}
            visible={stageView === "field"}
            courseActive={source === "simulator" && mode === "practice"}
            onFrame={receiveSimulatorFrame}
            onCourseChange={changeCourse}
            courseUndoCount={courseHistory.length}
            onUndoCourse={undoCourse}
            onReset={resetFlight}
            overlay={
              liveCamera && (
                <button
                  className="camera-pip"
                  aria-label="Open the camera view"
                  title="This is what your vision blocks see. Click to open the camera."
                  onClick={() => setView("camera")}
                >
                  {source === "drone" ? (
                    <img
                      crossOrigin="anonymous"
                      src="http://127.0.0.1:8787/video"
                      alt=""
                    />
                  ) : (
                    <video autoPlay playsInline muted ref={attachStream} />
                  )}
                  <span className={found ? "seeing" : ""}>
                    {found
                      ? "Sees " + seeing
                      : wanted
                        ? "Looking for " + wanted
                        : seeing
                          ? "Sees " + seeing
                          : "Camera on"}
                  </span>
                </button>
              )
            }
            onUseCourse={() => {
              if (mode === "practice") {
                if (source !== "simulator") clearPredictions();
                setSource("simulator");
                setTestImage("");
              }
            }}
            detections={vision.source === "simulator" ? vision.detections : []}
            modelPrediction={
              project.trained && scores[0]
                ? `Your model: ${project.classes.find((c) => c.id === scores[0].id)?.name ?? "Class"} · ${Math.round(scores[0].score * 100)}%`
                : project.trained
                  ? "Waiting for your model’s next guess…"
                  : "Train a model in Teach to see its guesses here."
            }
            collision={courseCollisionMessage}
          />
        </div>
        {stageView === "camera" && (
          <>
            <div className="camera-image">
              {testImage ? (
                <img src={testImage} alt="Test input" />
              ) : source === "simulator" && mode === "practice" ? (
                <canvas
                  ref={simulatorPreview}
                  className="simulator-camera-preview"
                  aria-label="Simulated drone camera"
                />
              ) : source === "drone" && connected ? (
                <img
                  crossOrigin="anonymous"
                  src="http://127.0.0.1:8787/video"
                  alt="Live Tello camera"
                />
              ) : cameraOn ? (
                <video autoPlay playsInline muted ref={preview} />
              ) : (
                <div className="camera-empty">
                  <span className="empty-symbol">
                    <Video size={26} />
                  </span>
                  <h3>Turn on the camera</h3>
                  <p>
                    {page === "teach"
                      ? "Switch the input on to try your model with the webcam."
                      : page === "vision"
                        ? "See what the detectors find, live."
                        : "Vision blocks react to what this camera sees."}
                  </p>
                  <button
                    className="primary"
                    disabled={running || training}
                    onClick={() => void enableCamera()}
                  >
                    Turn on camera
                  </button>
                  {page !== "teach" && (
                    <button
                      className="link-button"
                      onClick={() => testInput.current?.click()}
                    >
                      <ImagePlus size={14} /> Test an image instead
                    </button>
                  )}
                </div>
              )}
            </div>
            {page !== "teach" &&
              (cameraOn ||
                source === "drone" ||
                source === "simulator" ||
                testImage) && (
              <svg
                className="detection-overlay"
                viewBox={`0 0 ${vision.width} ${vision.height}`}
                preserveAspectRatio="xMidYMid meet"
                aria-label="Detected targets and hand landmarks"
              >
                {vision.detections.map((d, i) => {
                  const [x, y, w, h] = d.box ?? [0, 0, 0, 0],
                    color =
                      d.kind === "gesture"
                        ? "#da8fff"
                        : d.kind === "color"
                          ? "#63e6e2"
                          : "#64b5ff";
                  return (
                    <g key={d.key + i} style={{ color }}>
                      {d.box && (
                        <>
                          <rect
                            x={x * vision.width}
                            y={y * vision.height}
                            width={w * vision.width}
                            height={h * vision.height}
                            rx="6"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                          />
                          <rect
                            x={x * vision.width}
                            y={Math.max(0, y * vision.height - 25)}
                            width={Math.min(230, d.label.length * 9 + 45)}
                            height="25"
                            rx="6"
                            fill="currentColor"
                          />
                          <text
                            x={x * vision.width + 7}
                            y={Math.max(18, y * vision.height - 7)}
                            fill="#07111f"
                            fontSize="15"
                            fontWeight="600"
                          >
                            {d.label.replaceAll("_", " ")}{" "}
                            {vision.source === "simulator" &&
                            d.kind !== "gesture"
                              ? "· sim"
                              : Math.round(d.score * 100) + "%"}
                          </text>
                        </>
                      )}
                      {d.points &&
                        HAND_LINES.map(([a, b]) => (
                          <line
                            key={a + "-" + b}
                            x1={d.points![a].x * vision.width}
                            y1={d.points![a].y * vision.height}
                            x2={d.points![b].x * vision.width}
                            y2={d.points![b].y * vision.height}
                            stroke="currentColor"
                            strokeWidth="2"
                          />
                        ))}
                      {d.points?.map((p, i) => (
                        <circle
                          key={i}
                          cx={p.x * vision.width}
                          cy={p.y * vision.height}
                          r="3"
                          fill="white"
                        />
                      ))}
                    </g>
                  );
                })}
              </svg>
            )}
            <div className="camera-chips source-toolbar">
              {testImage ? (
                <>
                  <span className="chip">Test image</span>
                  <button
                    className="chip"
                    onClick={() => {
                      setTestImage("");
                      clearPredictions();
                    }}
                  >
                    Back to live
                  </button>
                </>
              ) : (
                <>
                  {source === "simulator" && mode === "practice" && (
                    <span className="chip simulator-source-label">
                      Simulated camera
                    </span>
                  )}
                  {cameraOn && source === "webcam" && page !== "teach" && (
                    <button
                      className="chip"
                      disabled={locked}
                      onClick={cameraOff}
                    >
                      Turn off camera
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
  );
  const stageStats = stageExtras && (
        <div className="stage-stats telemetry-row">
          <div>
            <small>Altitude</small>
            <b>
              {mode === "tello" ? (telemetry.h ?? "—") : Math.round(flight.z)}
              <em>cm</em>
            </b>
          </div>
          <div>
            <small>Heading</small>
            <b>
              {((Math.round(
                mode === "tello" ? (telemetry.yaw ?? 0) : flight.yaw,
              ) %
                360) +
                360) %
                360}
              <em>°</em>
            </b>
          </div>
          {mode === "tello" && (
            <div>
              <small>Battery</small>
              <b>
                {telemetry.bat ?? "—"}
                <em>%</em>
              </b>
            </div>
          )}
          <div className="stat-sees">
            <small>Sees</small>
            <b className={seeing ? "seeing" : ""}>{seeing || "—"}</b>
          </div>
        </div>
      );
  const stagePilot = stageExtras && (
        <div className={"pilot " + (manual ? "open" : "")}>
          <button
            className="pilot-toggle"
            aria-expanded={manual}
            onClick={() => setManual(!manual)}
          >
            <Gamepad2 size={16} />
            <span>Fly by hand</span>
            <ChevronDown size={15} />
          </button>
          {manual && (
            <div className="pilot-pad">
              <button
                className="pilot-takeoff tinted"
                disabled={running || flight.airborne || !!busy}
                onClick={() => pilot("takeoff")}
              >
                <LabIcon name="takeoff" size={17} />
                Take off
              </button>
              <div className="pilot-grid" role="group" aria-label="Move">
                {pilotButton("turnLeft", "turn left", "turnLeft")}
                {pilotButton("forward", "forward", "forward")}
                {pilotButton("turn", "turn right", "turn")}
                {pilotButton("left", "left", "left")}
                {pilotButton("back", "back", "back")}
                {pilotButton("right", "right", "right")}
              </div>
              <div className="pilot-climb" role="group" aria-label="Height">
                {pilotButton("up", "climb", "up")}
                {pilotButton("down", "descend", "down")}
              </div>
              <small>
                Each press moves 20 cm or turns 30°.{" "}
                {mode === "tello" ? "Land" : "Stop"} or Esc brings it down.
              </small>
            </div>
          )}
        </div>
      );
  const camera = (
    <section className="panel stage-panel camera-panel" data-region="stage">
      <div className="stage-bar">
        {showViewSwitch ? (
          stageSwitch
        ) : (
          <h2 className="panel-title">Camera</h2>
        )}
        <div className="stage-bar-tools">
          {stageView === "camera" && sourceMenu()}
          {page === "code" && (
            <button
              className="icon-button quiet collapse-camera"
              aria-label="Hide simulator panel"
              title="Hide this panel"
              onClick={toggleCameraPanel}
            >
              <PanelRightClose size={18} />
            </button>
          )}
        </div>
      </div>
      {stageBody}
      {stageStats}
      {stagePilot}
    </section>
  );
  // Teach's Preview: the camera as input, the model's guesses as output.
  const previewLive = project.trained || source !== "webcam",
    inputOn = !!testImage || source !== "webcam" || cameraOn;
  const teachPreview = (
    <section className="panel preview-panel" data-region="stage">
      <div className="panel-head">
        <h2 className="panel-title">Preview</h2>
        <button
          className="primary use-button"
          disabled={!project.trained || training}
          title={
            project.trained
              ? "Use this model with the “my model” blocks"
              : "Train a model first"
          }
          onClick={() => changePage("code")}
        >
          Use it in Code <ArrowRight size={16} />
        </button>
      </div>
      {previewLive ? (
        <div className="preview-scroll">
          <div className="preview-input">
            <span>Input</span>
            <button
              className="switch"
              role="switch"
              aria-checked={inputOn}
              aria-label="Preview input"
              disabled={locked || source !== "webcam" || !!testImage}
              onClick={() => {
                if (cameraOn) {
                  cameraOff();
                  setRecorder("");
                } else void enableCamera();
              }}
            >
              <i />
            </button>
            {sourceMenu(true)}
            {showViewSwitch && stageSwitch}
          </div>
          {stageBody}
          {stageStats}
          {stagePilot}
          <div className="preview-output">
            <span className="preview-label">Output</span>
            {project.trained ? (
              <OutputBars project={project} scores={scores} />
            ) : (
              <p className="empty-note">
                Train a model to see its guesses here.
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="preview-empty">
          Train a model on the left to preview it here.
        </p>
      )}
    </section>
  );
  return (
    <div className="studio-shell" data-page={page}>
      <div className="silk-backdrop">
        <Silk
          color="#3b82f6"
          sheenColor="#ffffff"
          speed={5}
          scale={1}
          rotation={0}
          sheen={0.5}
          depth={0.5}
          glow={0.3}
          noiseIntensity={1.5}
          mouseInteraction
          clickRipple
          intro
          ripple={1}
          wave={1}
          variation={0}
          interactionStrength={1}
          fade={0}
          lightMode={false}
          paused={
            reduced ||
            training ||
            !!loading ||
            !!busy ||
            running ||
            workspaceDragging
          }
          dpr={1}
        />
      </div>
      <header className="topbar studio-header">
        <div className="topbar-lead">
          <a href="/" className="studio-brand" title="Back to Devan Experiments">
            <Logo />
            <span>
              winglab<span className="brand-plus">+</span>
            </span>
          </a>
          <Menu
            label={"Project: " + project.name}
            className="doc-menu"
            triggerClassName="doc-title-button"
            align="start"
            trigger={
              <>
                <span className="doc-name">
                  <span>{project.name || "Untitled project"}</span>
                  <ChevronDown size={14} />
                </span>
                <small className={"doc-state " + (working ? "working" : "")}>
                  {working && <Loader2 size={11} className="spin" />}
                  {status}
                </small>
              </>
            }
          >
            <label className="menu-field">
              <span>Project name</span>
              <input
                aria-label="Project name"
                value={project.name}
                maxLength={60}
                disabled={locked}
                onChange={(e) =>
                  setProject((p) => ({ ...p, name: e.target.value }))
                }
              />
            </label>
            <hr />
            <button
              data-close
              disabled={locked}
              onClick={() => projectInput.current?.click()}
            >
              <FolderOpen size={16} /> Open…
            </button>
            <button data-close onClick={() => exportFile(project)}>
              <Download size={16} /> Save a copy
            </button>
            <button
              data-close
              disabled={locked}
              onClick={() => setModal("new")}
            >
              <FilePlus2 size={16} /> New project…
            </button>
            <hr />
            <button
              data-close
              disabled={locked}
              onClick={() => setModal("starters")}
            >
              <BookOpen size={16} /> Starter programs…
            </button>
            <button
              data-close
              disabled={running || flight.airborne}
              onClick={() => setModal("log")}
            >
              <Activity size={16} /> Flight log…
            </button>
          </Menu>
        </div>
        <nav className="segmented page-tabs" aria-label="Workspaces">
          {(
            [
              ["code", "Code", "code"],
              ["vision", "Vision", "vision"],
              ["teach", "Teach", "teach"],
            ] as [Page, string, LabSymbol][]
          ).map(([id, label, icon]) => (
            <button
              key={id}
              className={page === id ? "active" : ""}
              aria-current={page === id ? "page" : undefined}
              onClick={() => changePage(id)}
            >
              <LabIcon name={icon} size={16} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="topbar-actions header-actions">
          <button
            className={"tello-button " + (connected ? "connected" : "")}
            aria-label={connected ? "Tello connected" : "Connect Tello"}
            disabled={running || flight.airborne}
            onClick={() => setModal("connect")}
          >
            {connected ? <i className="status-dot" /> : <Wifi size={16} />}
            <span>
              {connected
                ? `Tello · ${telemetry.bat ?? "—"}%`
                : "Connect Tello"}
            </span>
          </button>
          <button
            className="icon-button quiet help-button"
            aria-label="Help and setup"
            title="How Winglab works"
            disabled={running || flight.airborne}
            onClick={() => setModal("help")}
          >
            <CircleHelp size={19} />
          </button>
        </div>
      </header>
      <div className="segmented mobile-pane-tabs">
        {mobileTabs.map(([id, name]) => (
          <button
            key={id}
            className={focus === id ? "active" : ""}
            onClick={() => {
              setFocus(id);
              if (page === "code") {
                setCameraCollapsed(id !== "stage");
                try {
                  localStorage.setItem(
                    "winglab.cameraCollapsed",
                    String(id !== "stage"),
                  );
                } catch {}
              }
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <main
        className={
          "studio-layout mode-" +
          page +
          (page === "code"
            ? cameraCollapsed
              ? " camera-collapsed"
              : " camera-expanded"
            : "")
        }
        data-focus={focus}
      >
        {page === "teach" ? (
          <>
            <SamplesPanel
              project={project}
              busy={locked}
              recorder={recorder}
              ready={engineReady}
              live={recorder ? liveView() : null}
              sourceMenu={sourceMenu()}
              cameraLabel={
                source === "drone"
                  ? "Tello camera"
                  : source === "simulator"
                    ? "Simulator"
                    : "Webcam"
              }
              onOpen={(id) => void openRecorder(id)}
              onClose={closeRecorder}
              onCameraOn={() => void enableCamera()}
              onDrop={(id, files) => {
                uploadClass.current = id;
                void upload(files);
              }}
              onName={(id, name) =>
                setProject((p) => ({
                  ...p,
                  classes: p.classes.map((c) =>
                    c.id === id ? { ...c, name } : c,
                  ),
                }))
              }
              capturing={capturing}
              onCapture={(id) => void capture(id, 1)}
              onHold={(id) => {
                holdStop.current = false;
                void capture(id, 80, true);
              }}
              onRelease={() => {
                holdStop.current = true;
              }}
              onUpload={(id) => {
                uploadClass.current = id;
                imagesInput.current?.click();
              }}
              onRemove={(id, example) =>
                mutateClasses(
                  (p) => ({
                    ...p,
                    classes: p.classes.map((c) =>
                      c.id === id
                        ? {
                            ...c,
                            examples: c.examples.filter(
                              (e) => e.id !== example,
                            ),
                          }
                        : c,
                    ),
                  }),
                  project.trained
                    ? "Image removed. The model needs training again."
                    : "Image removed.",
                )
              }
              onAdd={() =>
                mutateClasses((p) => ({
                  ...p,
                  classes: [
                    ...p.classes,
                    {
                      id: uid(),
                      name: "Class " + (p.classes.length + 1),
                      color: COLORS[p.classes.length],
                      examples: [],
                    },
                  ],
                }))
              }
              onDelete={(id) =>
                mutateClasses(
                  (p) => {
                  const classes = p.classes
                    .filter((c) => c.id !== id)
                    .map((c, i) => ({ ...c, color: COLORS[i] }));
                  return {
                    ...p,
                    classes,
                    blocks: remap(p.blocks, id, classes[0].id),
                    workspace: p.workspace && {
                      ...p.workspace,
                      stacks: p.workspace.stacks.map((s) => ({
                        ...s,
                        blocks: remap(s.blocks, id, classes[0].id),
                      })),
                    },
                  };
                  },
                  `Removed “${project.classes.find((c) => c.id === id)?.name ?? "class"}” and its images.`,
                )
              }
              onClear={(id) =>
                mutateClasses(
                  (p) => ({
                    ...p,
                    classes: p.classes.map((c) =>
                      c.id === id ? { ...c, examples: [] } : c,
                    ),
                  }),
                  `Cleared the images in “${project.classes.find((c) => c.id === id)?.name ?? "class"}”.`,
                )
              }
            />
            <TrainingPanel
              project={project}
              epochs={epochs}
              setEpochs={setEpochs}
              training={training}
              busy={locked}
              points={points}
              onTrain={() => void train()}
              onCancel={() => trainingController.current?.abort()}
            />
            {teachPreview}
          </>
        ) : page === "vision" ? (
          <>
            <PresetsPanel
              project={project}
              enabled={enabled}
              loading={loading}
              onToggle={(name) => void toggleDetector(name)}
              onTeach={() => changePage("teach")}
              onCode={() => changePage("code")}
            />
            {camera}
            {readings}
          </>
        ) : (
          <>
            <div className="editor-region" data-region="editor">
              <BlockEditor
                state={editorState(project)}
                classes={project.classes}
                running={locked}
                active={active}
                onChange={changeWorkspace}
                onUndo={undo}
                canUndo={history.length > 0}
                cameraCollapsed={cameraCollapsed}
                onToggleCamera={toggleCameraPanel}
                onInteraction={setWorkspaceDragging}
                onStarters={() => setModal("starters")}
                failed={failed}
              />
            </div>
            <div className="code-flight-column" data-region="stage">
              {camera}
            </div>
          </>
        )}
      </main>
      {showLaunch && (
        <div className="launch-bar">
          <button
            className="flight-options-button icon-button"
            aria-label="Studio menu"
            onClick={() => setModal("flight")}
            disabled={running || flight.airborne}
          >
            <SlidersHorizontal size={19} />
          </button>
          {showModes && (
          <div
            className="segmented mode-picker"
            role="group"
            aria-label="Where the program runs"
          >
            <button
              className={mode === "practice" ? "active" : ""}
              aria-pressed={mode === "practice"}
              disabled={running || flight.airborne}
              onClick={() => switchMode("practice")}
            >
              Simulator
            </button>
            <button
              className={mode === "tello" ? "active" : ""}
              aria-pressed={mode === "tello"}
              disabled={running || flight.airborne}
              onClick={() => switchMode("tello")}
            >
              Real Tello
            </button>
          </div>
          )}
          {mode === "tello" ? (
            <div className="real-mode-note">
              <ShieldCheck size={16} />
              <span>Blocks move a real drone. Esc lands it.</span>
            </div>
          ) : (
            showSignal && (
              <label className="signal-picker">
                <span>Pretend it sees</span>
                <select
                  className="quiet-select"
                  aria-label="Simulator test signal"
                  value={demo}
                  disabled={training}
                  onChange={(e) => setDemo(e.target.value)}
                >
                  {signalOptions}
                </select>
              </label>
            )
          )}
          {toast ? (
            <div
              key={toast.text}
              className={"bar-message " + (toast.tone ?? "")}
              role={toast.tone === "error" ? "alert" : "status"}
            >
              {message}
            </div>
          ) : needsModel ? (
            <div className="launch-notice" role="status">
              <TriangleAlert size={16} />
              <span>
                This program uses your own model, and it isn’t trained yet.
              </span>
              <button
                className="link-button"
                disabled={locked}
                onClick={() => changePage("teach")}
              >
                Teach it
              </button>
            </div>
          ) : (
            <button
              className="log-line"
              title="Open the flight log"
              disabled={running || flight.airborne}
              onClick={() => setModal("log")}
            >
              <Activity size={14} />
              <span>{notes[0]}</span>
            </button>
          )}
          <div className="launch-actions">
            {runTip &&
              page === "code" &&
              loaded &&
              !running &&
              !modal &&
              !needsModel &&
              !toast && (
              <div className="run-tip" role="note">
                <span>Press Run to watch your program fly.</span>
                <button aria-label="Dismiss tip" onClick={dismissRunTip}>
                  <X size={13} strokeWidth={2.5} />
                </button>
              </div>
            )}
            <button
              className="primary run-button"
              title={"Run the program (" + RUN_KEYS + ")"}
              disabled={running || !!busy || training || flight.airborne}
              onClick={() => requestRun()}
            >
              {running ? (
                <Loader2 size={17} className="spin" />
              ) : (
                <Play size={15} fill="currentColor" />
              )}
              <span className="run-label">
                {running
                  ? "Running…"
                  : mode === "tello"
                    ? "Run on Tello"
                    : "Run in simulator"}
              </span>
              <span className="run-short">{running ? "Running" : "Run"}</span>
            </button>
            <button
              className="danger land-button"
              disabled={
                !running && !flight.airborne && !(mode === "tello" && connected)
              }
              onClick={() =>
                stop(
                  mode === "tello"
                    ? "Land requested. Check the drone has landed."
                    : "Simulator stopped.",
                )
              }
            >
              {mode === "tello" ? (
                <PlaneLanding size={17} />
              ) : (
                <Square size={13} fill="currentColor" />
              )}
              <span>{mode === "tello" ? "Land" : "Stop"}</span>
              <kbd>esc</kbd>
            </button>
          </div>
        </div>
      )}
      <video
        ref={video}
        muted
        autoPlay
        playsInline
        className="inference-camera"
        aria-hidden="true"
      />
      <input
        hidden
        ref={imagesInput}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => void upload(e.target.files)}
      />
      <input
        hidden
        ref={projectInput}
        type="file"
        accept=".json"
        onChange={(e) => void importProject(e.target.files?.[0])}
      />
      <input
        hidden
        ref={testInput}
        type="file"
        accept="image/*"
        onChange={(e) => void testFile(e.target.files?.[0])}
      />
      {toast && !showLaunch && (
        <div
          className={"toast " + (toast.tone ?? "")}
          role={toast.tone === "error" ? "alert" : "status"}
        >
          {message}
        </div>
      )}
      {modal && (
        <Dialog
          title={
            modal === "connect"
              ? "Connect your Tello"
              : modal === "arm"
                ? "Ready for a real flight?"
                : modal === "starters"
                  ? "Starter programs"
                  : modal === "project"
                    ? "Project"
                    : modal === "flight"
                      ? "Flight options"
                      : modal === "new"
                        ? "Start a new project?"
                        : modal === "log"
                          ? "Flight log"
                          : "How Winglab works"
          }
          wide={modal === "starters" || modal === "help"}
          close={() => setModal(null)}
        >
          {modal === "flight" && (
            <div className="studio-menu">
              {showModes && (
              <>
              <div className="section-label">
                <span>Run the program on</span>
              </div>
              <div className="segmented studio-mode-options">
                <button
                  className={mode === "practice" ? "active" : ""}
                  onClick={() => {
                    switchMode("practice");
                    setModal(null);
                  }}
                >
                  Simulator
                </button>
                <button
                  className={mode === "tello" ? "active" : ""}
                  onClick={() => {
                    if (connected) {
                      switchMode("tello");
                      setModal(null);
                    } else setModal("connect");
                  }}
                >
                  Real Tello
                </button>
              </div>
              </>
              )}
              {mode === "practice" && showSignal && (
                <label className="form-field">
                  <span>Pretend it sees</span>
                  <select
                    aria-label="Menu test signal"
                    value={demo}
                    onChange={(e) => setDemo(e.target.value)}
                  >
                    {signalOptions}
                  </select>
                  <small>
                    Tests your “if” and “wait for” blocks without a camera.
                    Simulator only.
                  </small>
                </label>
              )}
              <div className="setting-group">
                <button
                  className="setting-row nav-row"
                  onClick={() => setModal("project")}
                >
                  <FolderOpen size={18} />
                  <span className="setting-words">
                    <b>Project files</b>
                  </span>
                  <ChevronRight size={17} />
                </button>
                <button
                  className="setting-row nav-row"
                  onClick={() => setModal("starters")}
                >
                  <BookOpen size={18} />
                  <span className="setting-words">
                    <b>Starter programs</b>
                  </span>
                  <ChevronRight size={17} />
                </button>
                <button
                  className="setting-row nav-row"
                  onClick={() => setModal("help")}
                >
                  <CircleHelp size={18} />
                  <span className="setting-words">
                    <b>How Winglab works</b>
                  </span>
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
          )}
          {modal === "connect" && (
            <>
              <div className={"dialog-hero " + (connecting ? "searching" : "")}>
                <LabIcon name="drone" size={34} />
              </div>
              <ol className="steps">
                <li>
                  <span>1</span>
                  <div>
                    <b>Turn on your Tello</b>
                    <p>Set it on a clear, level surface.</p>
                  </div>
                </li>
                <li>
                  <span>2</span>
                  <div>
                    <b>Join its Wi-Fi on this computer</b>
                    <p>
                      The network is named TELLO-XXXX. Then come back here.
                    </p>
                    {navigator.userAgent.includes("Windows") && (
                      <a
                        className="link-button wifi-settings"
                        href="ms-settings:network-wifi"
                      >
                        Open Wi-Fi settings
                      </a>
                    )}
                  </div>
                </li>
              </ol>
              {connecting && (
                <div className="inline-status pairing-progress" role="status">
                  <Loader2 size={16} className="spin" />
                  <span>{connectionStep || "Preparing your connection…"}</span>
                </div>
              )}
              {connectionError && !connecting && (
                <div className="inline-status error pairing-error" role="alert">
                  <WifiOff size={16} />
                  <p>{connectionError}</p>
                </div>
              )}
              {connected ? (
                <div className="connected-box">
                  <span>
                    <Check size={16} strokeWidth={3} />
                    Connected · {telemetry.bat ?? "—"}% battery
                  </span>
                  <button
                    className="quiet-button"
                    onClick={() => {
                      bridge.current?.close();
                      setMode("practice");
                      setView("field");
                      setModal(null);
                    }}
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <button
                  className="primary wide large"
                  disabled={connecting}
                  onClick={() => void connect()}
                >
                  {connecting
                    ? "Connecting…"
                    : connectionError
                      ? "Try again"
                      : "Connect"}
                </button>
              )}
              <p className="dialog-footnote">
                Winglab sets up the connection for you. No internet is needed
                while you’re on the drone’s Wi-Fi. If Windows asks about its
                firewall the first time, choose Allow, or the drone’s camera
                and battery readings can’t get through.
              </p>
            </>
          )}
          {modal === "project" && (
            <div className="project-actions">
              <label className="form-field">
                <span>Project name</span>
                <input
                  aria-label="Rename project"
                  value={project.name}
                  maxLength={60}
                  onChange={(e) =>
                    setProject((p) => ({ ...p, name: e.target.value }))
                  }
                />
              </label>
              <div className="setting-group">
                <button
                  className="setting-row nav-row"
                  onClick={() => {
                    setModal(null);
                    projectInput.current?.click();
                  }}
                >
                  <FolderOpen size={18} />
                  <span className="setting-words">
                    <b>Open project</b>
                    <small>Load images, a model and blocks</small>
                  </span>
                </button>
                <button
                  className="setting-row nav-row"
                  onClick={() => exportFile(project)}
                >
                  <Download size={18} />
                  <span className="setting-words">
                    <b>Save a copy</b>
                    <small>Everything in one project file</small>
                  </span>
                </button>
                <button
                  className="setting-row nav-row"
                  onClick={() => setModal("new")}
                >
                  <FilePlus2 size={18} />
                  <span className="setting-words">
                    <b>New project</b>
                    <small>Start fresh</small>
                  </span>
                </button>
              </div>
            </div>
          )}
          {modal === "arm" && (
            <>
              <p className="dialog-intro">
                This program will move a physical drone. Tick each one to
                continue.
              </p>
              <div className="setting-group">
                {[
                  "Propeller guards are on and the flight area is clear.",
                  "An adult pilot is watching and can press Land.",
                  "I tested these blocks and checked the live camera.",
                ].map((text, i) => (
                  <label className="setting-row pilot-check" key={i}>
                    <input
                      type="checkbox"
                      checked={checks[i]}
                      onChange={(e) =>
                        setChecks((list) =>
                          list.map((v, n) => (i === n ? e.target.checked : v)),
                        )
                      }
                    />
                    <span>{text}</span>
                  </label>
                ))}
              </div>
              <p className="dialog-footnote flight-limits">
                Battery {telemetry.bat ?? "—"}% · moves up to 200 cm · 90-second
                limit. Vision is experimental and does not avoid obstacles.
                Following needs the live Tello camera.
              </p>
              <button
                className="primary wide large"
                disabled={!checks.every(Boolean) || !connected}
                onClick={() => {
                  setModal(null);
                  const job = pendingRun.current;
                  if (job) void run(job.program, job.hold);
                }}
              >
                <Play size={15} fill="currentColor" /> Start real flight
              </button>
            </>
          )}
          {modal === "starters" && (
            <>
              <p className="dialog-intro">
                Pick one to load, then change it. Your image classes and model
                stay as they are, and Undo brings your old blocks back.
              </p>
              <div className="starter-grid">
                {(
                  [
                    [
                      "square",
                      "Fly a square",
                      "loop",
                      "logic",
                      "Four moves, four turns, one loop.",
                      "",
                    ],
                    [
                      "model",
                      "Go on my signal",
                      "see",
                      "vision",
                      "Wait for a class you taught, then fly forward.",
                      "Needs a trained model",
                    ],
                    [
                      "gesture",
                      "Palm to land",
                      "hand",
                      "hands",
                      "An open palm becomes the landing signal.",
                      "Uses the camera",
                    ],
                    [
                      "objects",
                      "Bottle spotter",
                      "object",
                      "vision",
                      "Find a bottle, then save a photo of it.",
                      "Uses the camera",
                    ],
                    [
                      "colors",
                      "Red means turn",
                      "color",
                      "hands",
                      "A bright red target triggers a turn.",
                      "Uses the camera",
                    ],
                    [
                      "follow",
                      "Follow the leader",
                      "follow",
                      "vision",
                      "Follow a person slowly for five seconds.",
                      "Uses the camera",
                    ],
                  ] as [string, string, LabSymbol, string, string, string][]
                ).map(([id, name, icon, tone, copy, needs]) => (
                  <button
                    key={id}
                    className="starter-card"
                    onClick={() => starter(id)}
                  >
                    <span className={"block-icon " + tone}>
                      <LabIcon name={icon} size={18} />
                    </span>
                    <b>{name}</b>
                    <p>{copy}</p>
                    {needs && <small>{needs}</small>}
                  </button>
                ))}
              </div>
              <p className="dialog-footnote">
                No camera handy? In the simulator, choose something for the
                drone to pretend it sees, next to the Run button.
              </p>
            </>
          )}
          {modal === "new" && (
            <>
              <p className="dialog-intro">
                A new project clears your images, model and blocks. Save a copy
                first if you want to keep them.
              </p>
              <button
                className="quiet-button wide large"
                onClick={() => exportFile(project)}
              >
                <Download size={17} />
                Save a copy first
              </button>
              <button
                className="primary wide large"
                onClick={() => {
                  setProject(starterProject());
                  setCourseHistory([]);
                  setHistory([]);
                  setFailed(null);
                  setPoints([]);
                  setTestImage("");
                  clearPredictions();
                  setDemo("");
                  setModal(null);
                  changePage("code");
                }}
              >
                Start new project
              </button>
            </>
          )}
          {modal === "log" && (
            <>
              <ol className="full-log">
                {notes.map((text, i) => (
                  <li key={i}>{text}</li>
                ))}
              </ol>
              <button
                className="quiet-button wide large"
                onClick={() => {
                  const url = URL.createObjectURL(
                    new Blob([notes.slice().reverse().join("\n")], {
                      type: "text/plain",
                    }),
                  );
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "winglab-flight-log.txt";
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                <Download size={17} />
                Export flight log
              </button>
            </>
          )}
          {modal === "help" && (
            <>
              <ol className="steps help-steps">
                <li>
                  <span className="block-icon flight">
                    <LabIcon name="code" size={18} />
                  </span>
                  <div>
                    <b>Code</b>
                    <p>
                      Snap blocks under “When I press Run”, then press Run to
                      watch the drone fly in the simulator. Starters gives you
                      a program to change.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="block-icon vision">
                    <LabIcon name="vision" size={18} />
                  </span>
                  <div>
                    <b>Vision</b>
                    <p>
                      Switch on ready-made detectors for objects, hand gestures
                      and colors, and watch what the camera finds. Vision
                      blocks let your program react to them.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="block-icon hands">
                    <LabIcon name="teach" size={18} />
                  </span>
                  <div>
                    <b>Teach</b>
                    <p>
                      Show the camera examples of your own classes, train a
                      model, and try it out. Then use it with the “my model”
                      blocks.
                    </p>
                  </div>
                </li>
              </ol>
              <div className="dialog-note">
                <b>Flying a real Tello</b>
                <p>
                  Power on the drone, join its Wi-Fi on this computer, then
                  choose Connect Tello. Keep this page visible while it flies.
                  Land and Esc interrupt the program. Lost connection, stale
                  telemetry and low battery all request a landing, but a broken
                  radio link can’t guarantee it arrives.
                </p>
              </div>
              <div className="dialog-note">
                <b>Handy keys</b>
                <p>
                  {RUN_KEYS} runs the program. Esc stops it or lands. Ctrl+Z
                  undoes a block edit. With a block selected, Space picks it up
                  and Delete removes it. Hold Ctrl and scroll to zoom the
                  canvas.
                </p>
              </div>
              <div className="dialog-note">
                <b>Private by design</b>
                <p>
                  Images, models and detection all stay on this computer.
                  Nothing is uploaded. A model’s confidence is an estimate, not
                  a guarantee, so test on new scenes before you fly.
                </p>
              </div>
              <button
                className="primary wide large"
                onClick={() => setModal(null)}
              >
                Done
              </button>
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}
function Dialog({
  title,
  close,
  wide = false,
  children,
}: {
  title: string;
  close: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const host = useRef<HTMLElement>(null);
  useEffect(() => {
    const prior = document.activeElement as HTMLElement;
    host.current?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const nodes = Array.from(
          host.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled),input:not(:disabled),select,a",
          ) ?? [],
        ),
        first = nodes[0],
        last = nodes.at(-1);
      if (
        e.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === host.current)
      ) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      document.removeEventListener("keydown", trap);
      prior?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        className={"dialog " + (wide ? "wide-dialog" : "")}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={host}
      >
        <div className="dialog-heading">
          <h2>{title}</h2>
          <button
            className="icon-button quiet dialog-close"
            aria-label="Close dialog"
            onClick={close}
          >
            <X size={17} />
          </button>
        </div>
        <div className="dialog-body">{children}</div>
      </section>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
