import React, { useRef, useState } from "react";
import {
  Video,
  Upload,
  Plus,
  Trash2,
  X,
  Check,
  Square,
  Ellipsis,
  Pencil,
} from "lucide-react";
import { Menu } from "./Menu";
import type { Project, TrainingPoint } from "../shared/project";

/*
  Teach follows the flow people know from Teachable Machine:
  classes on the left (each one records its own samples), training in the
  middle, and a live preview on the right.
*/

const EPOCHS = [20, 50, 100];

export function SamplesPanel({
  project,
  busy,
  capturing,
  recorder,
  ready,
  live,
  sourceMenu,
  cameraLabel,
  onOpen,
  onClose,
  onCameraOn,
  onName,
  onCapture,
  onHold,
  onRelease,
  onUpload,
  onDrop,
  onRemove,
  onAdd,
  onDelete,
  onClear,
}: {
  project: Project;
  busy: boolean;
  /** The class being recorded while its button is held. */
  capturing: string;
  /** The class whose camera is open, if any. */
  recorder: string;
  /** False while the vision engine is still loading. */
  ready: boolean;
  /** The live picture for the open recorder, or null while the camera is off. */
  live: React.ReactNode;
  sourceMenu: React.ReactNode;
  cameraLabel: string;
  onOpen: (id: string) => void;
  onClose: () => void;
  onCameraOn: () => void;
  onName: (id: string, name: string) => void;
  onCapture: (id: string) => void;
  onHold: (id: string) => void;
  onRelease: () => void;
  onUpload: (id: string) => void;
  onDrop: (id: string, files: FileList) => void;
  onRemove: (id: string, example: string) => void;
  onAdd: () => void;
  onDelete: (id: string) => void;
  onClear: (id: string) => void;
}) {
  const swallowClick = useRef(0),
    [dropping, setDropping] = useState("");
  // A click takes one picture. Holding keeps taking them until you let go.
  const press = (id: string) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    let held = false;
    const timer = window.setTimeout(() => {
      held = true;
      onHold(id);
    }, 300);
    const end = () => {
      clearTimeout(timer);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (held) {
        swallowClick.current = Date.now() + 500;
        onRelease();
      }
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  const samples = (
    id: string,
    name: string,
    list: Project["classes"][number]["examples"],
  ) =>
    list.map((e) => (
      <button
        className="sample-thumbnail"
        key={e.id}
        title="Remove this sample"
        aria-label={"Remove sample from " + name}
        disabled={busy}
        onClick={() => onRemove(id, e.id)}
      >
        <img src={e.image} alt="Image sample" />
        <Trash2 size={13} />
      </button>
    ));
  return (
    <section className="panel samples-panel" data-region="samples">
      <div className="panel-head">
        <h2 className="panel-title">Classes</h2>
      </div>
      <div className="sample-list">
        {project.classes.map((c, i) => {
          const count = c.examples.length,
            full = count >= 80,
            open = recorder === c.id,
            active = capturing === c.id;
          return (
            <article
              className={`sample-card ${open ? "recording" : ""} ${dropping === c.id ? "dropping" : ""}`}
              key={c.id}
              style={{ "--class-color": c.color } as React.CSSProperties}
              onDragOver={(e) => {
                if (busy || full || !e.dataTransfer.types.includes("Files"))
                  return;
                e.preventDefault();
                setDropping(c.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node))
                  setDropping("");
              }}
              onDrop={(e) => {
                setDropping("");
                if (busy || full || !e.dataTransfer.files.length) return;
                e.preventDefault();
                onDrop(c.id, e.dataTransfer.files);
              }}
            >
              <div className="sample-card-head">
                <i className="class-dot" />
                <input
                  aria-label={"Class " + (i + 1) + " name"}
                  title="Rename this class"
                  value={c.name}
                  maxLength={32}
                  disabled={busy}
                  style={{
                    width: `calc(${Math.max(c.name.length, 4)}ch + 20px)`,
                  }}
                  onChange={(e) => onName(c.id, e.target.value)}
                />
                <Pencil size={13} className="rename-hint" />
                <span className="head-spacer" />
                <Menu
                  label={"Options for " + c.name}
                  className="class-actions"
                  triggerClassName="icon-button quiet"
                  trigger={<Ellipsis size={18} />}
                  disabled={busy}
                >
                  <button
                    data-close
                    disabled={!count}
                    onClick={() => onClear(c.id)}
                  >
                    <Trash2 size={16} /> Remove all samples
                  </button>
                  {project.classes.length > 2 && (
                    <button
                      data-close
                      className="destructive"
                      onClick={() => onDelete(c.id)}
                    >
                      <X size={16} /> Delete class
                    </button>
                  )}
                </Menu>
              </div>
              {open ? (
                <div className="recorder">
                  <div className="recorder-live">
                    <div className="recorder-bar">
                      {sourceMenu}
                      <button
                        className="icon-button quiet"
                        aria-label={"Close " + cameraLabel.toLowerCase()}
                        title="Close the camera"
                        disabled={busy}
                        onClick={onClose}
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <div className="recorder-view">
                      {live ?? (
                        <button className="quiet-button" onClick={onCameraOn}>
                          Turn on camera
                        </button>
                      )}
                    </div>
                    <button
                      className={
                        "primary hold-button " + (active ? "capturing" : "")
                      }
                      disabled={(busy && !active) || full || !live || !ready}
                      title="Hold to keep recording. A click takes one picture."
                      onPointerDown={press(c.id)}
                      onContextMenu={(e) => e.preventDefault()}
                      onClick={() => {
                        if (Date.now() >= swallowClick.current) onCapture(c.id);
                      }}
                    >
                      {active
                        ? "Recording…"
                        : full
                          ? "This class is full"
                          : !ready
                            ? "Getting ready…"
                            : "Hold to record"}
                    </button>
                  </div>
                  <div className="recorder-samples">
                    <span className="sample-count">
                      {count ? (
                        <>
                          <b>{count}</b> image {count === 1 ? "sample" : "samples"}
                        </>
                      ) : (
                        "Add image samples"
                      )}
                    </span>
                    {count ? (
                      <div className="sample-images">
                        {samples(c.id, c.name, [...c.examples].reverse())}
                      </div>
                    ) : (
                      <p className="helper-copy">
                        Hold the button and move your object around: closer,
                        farther, tilted, in different light.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="sample-body">
                  <div className="sample-add">
                    <span>Add image samples:</span>
                    <div>
                      <button
                        className="sample-tile"
                        disabled={busy || full}
                        onClick={() => onOpen(c.id)}
                      >
                        <Video size={20} />
                        {cameraLabel}
                      </button>
                      <button
                        className="sample-tile"
                        aria-label={"Upload images for " + c.name}
                        title="Choose image files, or drag them onto this class"
                        disabled={busy || full}
                        onClick={() => onUpload(c.id)}
                      >
                        <Upload size={20} />
                        Upload
                      </button>
                    </div>
                  </div>
                  {count > 0 && (
                    <div className="sample-strip">
                      <span className="sample-count">
                        <b>{count}</b> image {count === 1 ? "sample" : "samples"}
                      </span>
                      <div className="sample-images">
                        {samples(
                          c.id,
                          c.name,
                          c.examples.slice(count > 12 ? -11 : -12),
                        )}
                        {count > 12 && (
                          <span
                            className="sample-more"
                            title={`${count - 11} more samples. Open the camera to see them all.`}
                          >
                            +{count - 11}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
        <button
          className="add-class-button"
          disabled={busy || project.classes.length >= 6}
          onClick={onAdd}
        >
          <Plus size={16} /> Add a class
        </button>
        <p className="helper-copy">
          Keep one class for “nothing” (just the background), so the model can
          tell when your target isn’t there.
        </p>
      </div>
    </section>
  );
}

/** Turn a held-back accuracy into words a first-time trainer can act on. */
function verdict(validation: number | undefined) {
  if (validation === undefined)
    return {
      tone: "plain",
      title: "Model trained",
      text: "Try it in Preview. With 5 or more samples in every class, Winglab can also score how well it learned.",
    };
  const percent = Math.round(validation * 100);
  return validation >= 0.9
    ? {
        tone: "good",
        title: `${percent}% right on samples it hadn’t seen`,
        text: "Looks strong. Try it in Preview with something new.",
      }
    : validation >= 0.7
      ? {
          tone: "fair",
          title: `${percent}% right on samples it hadn’t seen`,
          text: "A fair start. More varied samples will sharpen it.",
        }
      : {
          tone: "poor",
          title: `${percent}% right on samples it hadn’t seen`,
          text: "It’s mixing the classes up. Add more samples, and make each class look different from the others.",
        };
}

export function TrainingPanel({
  project,
  points,
  epochs,
  setEpochs,
  training,
  busy,
  onTrain,
  onCancel,
}: {
  project: Project;
  points: TrainingPoint[];
  epochs: number;
  setEpochs: (n: number) => void;
  training: boolean;
  busy: boolean;
  onTrain: () => void;
  onCancel: () => void;
}) {
  const series = points.length ? points : (project.head?.history ?? []),
    last = series.at(-1),
    ready = project.classes.every((c) => c.examples.length >= 3),
    maxLoss = Math.max(1, ...series.map((p) => p.loss)),
    trained = project.trained && !training,
    result = trained ? verdict(last?.validation) : null,
    round = training ? (last?.epoch ?? 0) : 0;
  return (
    <section className="panel training-panel" data-region="train">
      <div className="panel-head">
        <h2 className="panel-title">Training</h2>
      </div>
      <div className="training-content">
        {training ? (
          <>
            <div className="train-progress" role="status">
              <div>
                <span>Training…</span>
                <b>
                  {round} / {epochs}
                </b>
              </div>
              <div className="progress-track">
                <span style={{ width: (round / epochs) * 100 + "%" }} />
              </div>
            </div>
            <button className="danger wide" onClick={onCancel}>
              <Square size={14} fill="currentColor" /> Stop
            </button>
            <p className="helper-copy">
              Keep this tab open while it trains. Your samples stay on this
              computer.
            </p>
          </>
        ) : trained ? (
          <button className="quiet-button wide large" disabled>
            <Check size={16} strokeWidth={3} /> Model trained
          </button>
        ) : (
          <button
            className="primary wide large"
            disabled={!ready || busy}
            onClick={onTrain}
          >
            Train model
          </button>
        )}
        {result && (
          <div className={"verdict " + result.tone}>
            <b>{result.title}</b>
            <p>{result.text}</p>
          </div>
        )}
        {!training && !trained && !ready && (
          <div className="need-list">
            <p>Each class needs at least 3 samples first.</p>
            <ul>
              {project.classes.map((c) => (
                <li key={c.id}>
                  <i style={{ background: c.color }} />
                  <span>{c.name || "Unnamed class"}</span>
                  <b className={c.examples.length >= 3 ? "enough" : ""}>
                    {c.examples.length >= 3 ? (
                      <Check size={14} strokeWidth={3} />
                    ) : (
                      Math.min(c.examples.length, 3) + " of 3"
                    )}
                  </b>
                </li>
              ))}
            </ul>
          </div>
        )}
        <details className="training-details">
          <summary>Advanced</summary>
          <div className="field-row">
            <span id="epochs-label">Epochs</span>
            <div
              className="segmented small"
              role="group"
              aria-labelledby="epochs-label"
            >
              {EPOCHS.map((n) => (
                <button
                  key={n}
                  className={epochs === n ? "active" : ""}
                  aria-pressed={epochs === n}
                  disabled={busy}
                  onClick={() => setEpochs(n)}
                >
                  {n}
                </button>
              ))}
            </div>
            <small>
              One epoch is one pass through all your samples. More epochs take
              longer and often learn more.
            </small>
          </div>
          {trained && (
            <button
              className="quiet-button wide"
              disabled={!ready || busy}
              onClick={onTrain}
            >
              Train again
            </button>
          )}
          {series.length > 0 && (
            <>
              <div className="section-label">
                <span>Under the hood</span>
              </div>
              <div className="learning-chart">
                <div className="chart-head">
                  <span>Loss per epoch</span>
                  {last && <b>{last.loss.toFixed(3)}</b>}
                </div>
                <svg
                  viewBox="0 0 320 100"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label="Training loss by epoch"
                >
                  <path
                    className="chart-grid"
                    d="M0 25H320M0 50H320M0 75H320"
                  />
                  {series.length > 1 && (
                    <polyline
                      points={series
                        .map(
                          (p, i) =>
                            `${(i / Math.max(1, series.length - 1)) * 316 + 2},${94 - (p.loss / maxLoss) * 82}`,
                        )
                        .join(" ")}
                    />
                  )}
                </svg>
                <div className="chart-label">
                  <span>Lower is better</span>
                </div>
              </div>
              {last && !training && (
                <div className="training-metrics">
                  <span>
                    <small>Accuracy on training samples</small>
                    <b>{Math.round(last.accuracy * 100)}%</b>
                  </span>
                  <span>
                    <small>Accuracy on held-back samples</small>
                    <b>
                      {last.validation !== undefined
                        ? Math.round(last.validation * 100) + "%"
                        : "—"}
                    </b>
                  </span>
                </div>
              )}
              {!training && (
                <p className="helper-copy">
                  {project.head?.validationSamples
                    ? `${project.head.validationSamples} samples were held back from training and used to score the model. A high score still isn’t a promise: test new scenes before you fly.`
                    : "With 5 or more samples per class, some are held back to score the model."}
                </p>
              )}
            </>
          )}
        </details>
      </div>
    </section>
  );
}

/** Class-coloured confidence bars, as in the Preview's Output. */
export function OutputBars({
  project,
  scores,
}: {
  project: Project;
  scores: { id: string; score: number }[];
}) {
  return (
    <div className="output-bars">
      {project.classes.map((c) => {
        const score = scores.find((s) => s.id === c.id)?.score ?? 0,
          percent = Math.round(score * 100);
        return (
          <div
            className="output-row"
            key={c.id}
            style={{ "--class-color": c.color } as React.CSSProperties}
          >
            <span className="output-name" title={c.name}>
              {c.name}
            </span>
            <div
              className="output-track"
              role="meter"
              aria-label={c.name}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <span style={{ width: score * 100 + "%" }} />
              <b>{scores.length ? percent + "%" : "—"}</b>
            </div>
          </div>
        );
      })}
    </div>
  );
}
