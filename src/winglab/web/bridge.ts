type Handler = (data: any) => void;
export class DroneBridge {
  socket: WebSocket | null = null;
  heartbeat: ReturnType<typeof setInterval> | null = null;
  jobs = new Map<
    string,
    {
      resolve: () => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  constructor(public onMessage: Handler) {}
  async open(onStage?: (stage: string) => void) {
    if (this.socket?.readyState === WebSocket.OPEN) return;
    onStage?.("Preparing your drone connection…");
    let response: Response;
    try {
      response = await fetch("/api/winglab/bridge/start", {
        method: "POST",
        signal: AbortSignal.timeout(9000),
      });
    } catch {
      throw Error(
        "Winglab could not prepare the connection. Check that this page is open on the computer joined to Tello Wi-Fi, then retry.",
      );
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ready)
      throw Error(
        data.error ||
          "Restart Winglab to enable the built-in drone connection.",
      );
    onStage?.("Looking for Tello on Wi-Fi…");
    return new Promise<void>((resolve, reject) => {
      if (this.socket?.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }
      const ws = new WebSocket("ws://127.0.0.1:8787");
      this.socket = ws;
      ws.onopen = () => {
        this.heartbeat = setInterval(
          () => this.send({ type: "heartbeat" }),
          1000,
        );
        resolve();
      };
      ws.onerror = () =>
        reject(Error("The drone connection closed. Try connecting again."));
      ws.onclose = () => {
        if (this.heartbeat) clearInterval(this.heartbeat);
        this.socket = null;
        for (const job of this.jobs.values()) {
          clearTimeout(job.timer);
          job.reject(Error("The Tello connection closed."));
        }
        this.jobs.clear();
        this.onMessage({ type: "closed" });
      };
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === "result" && this.jobs.has(data.id)) {
          const job = this.jobs.get(data.id)!;
          this.jobs.delete(data.id);
          clearTimeout(job.timer);
          data.ok ? job.resolve() : job.reject(Error(data.error));
        }
        this.onMessage(data);
      };
    });
  }
  send(data: unknown) {
    if (this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify(data));
  }
  request(data: object) {
    return new Promise<void>((resolve, reject) => {
      if (this.socket?.readyState !== WebSocket.OPEN) {
        reject(Error("Connect your Tello first."));
        return;
      }
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        this.jobs.delete(id);
        reject(Error("Tello did not reply. Land and reconnect."));
      }, 22000);
      this.jobs.set(id, { resolve, reject, timer });
      this.send({ ...data, id });
    });
  }
  close() {
    this.socket?.close();
  }
}
