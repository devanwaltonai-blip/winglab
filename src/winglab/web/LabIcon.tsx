import React from "react";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowLeftToLine,
  ArrowRight,
  ArrowRightToLine,
  ArrowUp,
  ArrowUpFromLine,
  BatteryLow,
  Blocks,
  BrainCircuit,
  Camera,
  Crosshair,
  Drone,
  Eye,
  Footprints,
  Gauge,
  Hand,
  Hourglass,
  MessageSquareText,
  MoveVertical,
  OctagonX,
  Palette,
  Pause,
  PlaneLanding,
  PlaneTakeoff,
  Repeat,
  Repeat2,
  RotateCcw,
  RotateCw,
  ScanEye,
  ScanSearch,
  SlidersHorizontal,
  Split,
  Timer,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import { spec, type BlockType } from "../shared/catalog";

export type LabSymbol =
  | "drone"
  | "teach"
  | "vision"
  | "code"
  | "hand"
  | "color"
  | "loop"
  | "loopUntil"
  | "sensor"
  | "camera"
  | "wifi"
  | "takeoff"
  | "land"
  | "forward"
  | "back"
  | "left"
  | "right"
  | "up"
  | "down"
  | "turn"
  | "turnLeft"
  | "hover"
  | "speed"
  | "wait"
  | "waitFor"
  | "stop"
  | "note"
  | "see"
  | "object"
  | "target"
  | "targetLeft"
  | "targetRight"
  | "follow"
  | "battery"
  | "altitude"
  | "branch"
  | "confidence";

const GLYPHS: Record<LabSymbol, LucideIcon> = {
  drone: Drone,
  teach: BrainCircuit,
  vision: ScanEye,
  code: Blocks,
  hand: Hand,
  color: Palette,
  loop: Repeat,
  loopUntil: Repeat2,
  sensor: Gauge,
  camera: Camera,
  wifi: Wifi,
  takeoff: PlaneTakeoff,
  land: PlaneLanding,
  forward: ArrowUp,
  back: ArrowDown,
  left: ArrowLeft,
  right: ArrowRight,
  up: ArrowUpFromLine,
  down: ArrowDownToLine,
  turn: RotateCw,
  turnLeft: RotateCcw,
  hover: Pause,
  speed: Gauge,
  wait: Timer,
  waitFor: Hourglass,
  stop: OctagonX,
  note: MessageSquareText,
  see: Eye,
  object: ScanSearch,
  target: Crosshair,
  targetLeft: ArrowLeftToLine,
  targetRight: ArrowRightToLine,
  follow: Footprints,
  battery: BatteryLow,
  altitude: MoveVertical,
  branch: Split,
  confidence: SlidersHorizontal,
};

/** One line-icon family for the whole studio; bundled, no external requests. */
export function LabIcon({
  name,
  size = 20,
  className = "",
}: {
  name: LabSymbol;
  size?: number;
  className?: string;
}) {
  const Glyph = GLYPHS[name];
  return (
    <Glyph
      className={`lab-icon ${className}`}
      size={size}
      strokeWidth={2}
      aria-hidden="true"
    />
  );
}

export function blockSymbol(type: BlockType): LabSymbol {
  const symbols: Partial<Record<BlockType, LabSymbol>> = {
    takeoff: "takeoff",
    land: "land",
    forward: "forward",
    back: "back",
    left: "left",
    right: "right",
    up: "up",
    down: "down",
    move: "forward",
    turn: "turn",
    turnLeft: "turnLeft",
    hover: "hover",
    speed: "speed",
    if: "see",
    ifElse: "branch",
    until: "waitFor",
    ifObject: "object",
    untilObject: "waitFor",
    centerTarget: "target",
    trackTarget: "follow",
    snapshot: "camera",
    confidence: "confidence",
    ifGesture: "hand",
    untilGesture: "waitFor",
    ifColor: "color",
    untilColor: "waitFor",
    repeat: "loop",
    repeatUntil: "loopUntil",
    wait: "wait",
    log: "note",
    stop: "stop",
    ifBattery: "battery",
    ifAltitude: "altitude",
    ifTargetLeft: "targetLeft",
    ifTargetRight: "targetRight",
  };
  return (
    symbols[type] ??
    (spec(type).group === "hands"
      ? "hand"
      : spec(type).group === "sensors"
        ? "sensor"
        : "vision")
  );
}
