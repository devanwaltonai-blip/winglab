import type { Block } from "./project";
import { spec } from "./catalog";
export interface Runtime {
  signal: AbortSignal;
  active: (id: string) => void;
  condition: (block: Block) => boolean;
  command: (block: Block) => Promise<void>;
  pause: (ms: number) => Promise<void>;
  note: (text: string) => void;
  threshold: (n: number) => void;
  photo: () => Promise<void>;
  track: (block: Block) => Promise<void>;
}
class Finished extends Error {}
export async function executeProgram(blocks: Block[], r: Runtime) {
  let steps = 0;
  const started = Date.now();
  async function execute(list: Block[], depth = 0): Promise<void> {
    if (depth > 4) throw Error("Nesting limit reached.");
    for (const b of list) {
      if (r.signal.aborted) throw Error("Stopped");
      if (++steps > 650 || Date.now() - started > 90000)
        throw Error("Flight limit reached.");
      r.active(b.id);
      const s = spec(b.type);
      if (b.type === "stop") throw new Finished();
      if (b.type === "repeat") {
        for (let i = 0; i < b.value; i++) await execute(b.children, depth + 1);
      } else if (b.type === "repeatUntil") {
        let tries = 0;
        while (!r.condition(b)) {
          if (tries++ >= 10) throw Error("Repeated 10 times without seeing it, so the program stopped.");
          await execute(b.children, depth + 1);
          await r.pause(100);
        }
      } else if (b.type === "ifElse")
        await execute(
          r.condition(b) ? b.children : (b.otherwise ?? []),
          depth + 1,
        );
      else if (s.container) {
        const yes = r.condition(b);
        r.note(`${s.name}: ${yes ? "yes" : "no"}`);
        if (yes) await execute(b.children, depth + 1);
        else await r.pause(100);
      } else if (
        ["until", "untilObject", "untilGesture", "untilColor"].includes(b.type)
      ) {
        const until = Date.now() + 12000;
        while (!r.condition(b)) {
          if (Date.now() > until)
            throw Error(
              "Waited 12 seconds without seeing it, so the program stopped.",
            );
          await r.pause(100);
        }
      } else if (b.type === "wait") await r.pause(b.value * 1000);
      else if (b.type === "log") r.note(b.label);
      else if (b.type === "confidence") r.threshold(b.value);
      else if (b.type === "snapshot") await r.photo();
      else if (b.type === "centerTarget" || b.type === "trackTarget")
        await r.track(b);
      else await r.command(b);
    }
  }
  try {
    await execute(blocks);
  } catch (e) {
    if (!(e instanceof Finished)) throw e;
  } finally {
    r.active("");
  }
}
