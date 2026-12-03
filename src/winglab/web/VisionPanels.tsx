import React from "react";
import { Loader2, ImagePlus, ChevronRight, ArrowRight } from "lucide-react";
import type { Project } from "../shared/project";
import type { VisionSnapshot } from "../shared/detection";
import { GESTURES } from "../shared/catalog";
import { LabIcon, type LabSymbol } from "./LabIcon";
export interface Enabled {
  objects: boolean;
  gestures: boolean;
  colors: boolean;
}
const DETECTORS: {
  id: keyof Enabled;
  title: string;
  icon: LabSymbol;
  tone: string;
  copy: string;
}[] = [
  {
    id: "objects",
    title: "Objects",
    icon: "object",
    tone: "vision",
    copy: "People, bottles, cups and more",
  },
  {
    id: "gestures",
    title: "Hand gestures",
    icon: "hand",
    tone: "hands",
    copy: "Open palm, fist, thumbs up and more",
  },
  {
    id: "colors",
    title: "Colors",
    icon: "color",
    tone: "hands",
    copy: "Red, yellow, green and blue",
  },
];
export function PresetsPanel({
  project,
  enabled,
  loading,
  onToggle,
  onTeach,
  onCode,
}: {
  project: Project;
  enabled: Enabled;
  loading: string;
  onToggle: (name: keyof Enabled) => void;
  onTeach: () => void;
  onCode: () => void;
}) {
  return (
    <section className="panel presets-panel" data-region="samples">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Detectors</h2>
          <p className="panel-sub">
            Ready-made vision. Switch one on and show the camera something.
          </p>
        </div>
      </div>
      <div className="preset-list">
        <div className="setting-group">
          {DETECTORS.map((p) => (
            <div className="setting-row" key={p.id}>
              <span className={"block-icon " + p.tone}>
                <LabIcon name={p.icon} size={18} />
              </span>
              <span className="setting-words">
                <b>{p.title}</b>
                <small>
                  {loading === p.id ? "Loading the local model…" : p.copy}
                </small>
              </span>
              <button
                className="switch"
                role="switch"
                aria-checked={enabled[p.id]}
                aria-label={p.title}
                disabled={!!loading}
                onClick={() => onToggle(p.id)}
              >
                {loading === p.id && <Loader2 className="spin" size={14} />}
                <i />
              </button>
            </div>
          ))}
        </div>
        <div className="setting-group">
          <button className="setting-row nav-row" onClick={onTeach}>
            <span className="block-icon vision">
              <LabIcon name="teach" size={18} />
            </span>
            <span className="setting-words">
              <b>Your own model</b>
              <small>
                {project.trained
                  ? `Trained on ${project.classes.length} classes`
                  : "Teach it to recognize anything"}
              </small>
            </span>
            <ChevronRight size={18} />
          </button>
        </div>
        <p className="helper-copy">
          Everything runs on this computer. You don’t need to leave these on:
          a program switches on the detectors its blocks use when you press
          Run.
        </p>
      </div>
      <div className="panel-footer">
        <button className="quiet-button wide" onClick={onCode}>
          Use them in Code <ArrowRight size={16} />
        </button>
      </div>
    </section>
  );
}
export function ReadingsPanel({
  project,
  scores,
  vision,
  onThreshold,
  onTest,
  onClearTest,
  testImage,
  busy,
}: {
  project: Project;
  scores: { id: string; score: number }[];
  vision: VisionSnapshot;
  onThreshold: (n: number) => void;
  onTest: () => void;
  onClearTest: () => void;
  testImage: string;
  busy: boolean;
}) {
  const simulated = vision.source === "simulator";
  return (
    <section className="panel readings-panel" data-region="train">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Seeing now</h2>
        </div>
        <button className="link-button" disabled={busy} onClick={onTest}>
          <ImagePlus size={14} /> Test an image
        </button>
      </div>
      <div className="readings-scroll">
        {testImage && (
          <div className="tested-image">
            <img src={testImage} alt="Test input" />
            <span>
              Test image<small>Preview only. It never drives a flight.</small>
            </span>
            <button className="quiet-button" onClick={onClearTest}>
              Back to live
            </button>
          </div>
        )}
        <div className="detected-list">
          {vision.detections.length ? (
            vision.detections.map((d, i) => (
              <div key={d.key + i} className={"detection-row " + d.kind}>
                <span>
                  <i />
                  {d.kind === "gesture"
                    ? (GESTURES.find((g) => g[0] === d.label)?.[1] ?? d.label)
                    : d.label}
                </span>
                <b>
                  {simulated && d.kind !== "gesture"
                    ? "In view"
                    : Math.round(d.score * 100) + "%"}
                </b>
              </div>
            ))
          ) : (
            <p className="empty-note">
              {simulated
                ? "No course objects in view. Picture targets are read by your own model."
                : "Nothing detected yet. Turn on the camera and a detector, then show it a target."}
            </p>
          )}
        </div>
        {simulated && (
          <p className="helper-copy">
            Simulator camera: objects and colors come from what the course puts
            in view. Your own model reads the rendered picture.
          </p>
        )}
        <div className="section-label">
          <span>Your own model</span>
          {!project.trained && <span className="status-tag">Not trained</span>}
        </div>
        {project.trained ? (
          project.classes.map((c) => {
            const score = scores.find((s) => s.id === c.id)?.score ?? 0;
            return (
              <div className="score-row" key={c.id}>
                <div>
                  <span>
                    <i style={{ background: c.color }} />
                    {c.name}
                  </span>
                  <b>{scores.length ? Math.round(score * 100) + "%" : "—"}</b>
                </div>
                <div className="score-track">
                  <span
                    style={{ width: score * 100 + "%", background: c.color }}
                  />
                </div>
              </div>
            );
          })
        ) : (
          <p className="empty-note">
            Train a model in Teach and its guesses show up here.
          </p>
        )}
        <div className="section-label">
          <label htmlFor="threshold">How sure it must be</label>
          <b>{project.threshold}%</b>
        </div>
        <input
          id="threshold"
          className="slider"
          aria-label="Trigger confidence"
          type="range"
          min="50"
          max="99"
          value={project.threshold}
          disabled={busy}
          onChange={(e) => onThreshold(Number(e.target.value))}
        />
        <p className="helper-copy">
          A block reacts once a target stays above this for 0.6 seconds.
          {vision.ms > 0 && ` Each look takes ${Math.round(vision.ms)} ms.`}
        </p>
      </div>
    </section>
  );
}
