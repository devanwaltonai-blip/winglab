export function flightCommand(action, value = 50, direction = "forward") {
  if (["takeoff", "land", "stop", "emergency"].includes(action)) return action;
  if (action === "hover") return "stop";
  if (
    action === "move" &&
    ["forward", "back", "left", "right", "up", "down"].includes(direction) &&
    Number.isInteger(value) &&
    value >= 20 &&
    value <= 200
  )
    return `${direction} ${value}`;
  if (
    ["turn", "turnLeft"].includes(action) &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 360
  )
    return `${action === "turnLeft" ? "ccw" : "cw"} ${value}`;
  if (
    action === "speed" &&
    Number.isInteger(value) &&
    value >= 10 &&
    value <= 60
  )
    return `speed ${value}`;
  throw Error("Unsupported flight command or value outside classroom limits.");
}
export function rcCommand(values) {
  if (
    !Array.isArray(values) ||
    values.length !== 4 ||
    !values.every((v) => Number.isInteger(v) && Math.abs(v) <= 30)
  )
    throw Error("RC values must be four integers between -30 and 30.");
  return "rc " + values.join(" ");
}
export function parseTelemetry(text) {
  const result = {};
  for (const entry of text.split(";")) {
    const [key, value] = entry.split(":");
    if (
      [
        "bat",
        "h",
        "tof",
        "pitch",
        "roll",
        "yaw",
        "time",
        "templ",
        "temph",
        "vgx",
        "vgy",
        "vgz",
      ].includes(key) &&
      value !== undefined &&
      Number.isFinite(Number(value))
    )
      result[key] = Number(value);
  }
  return result;
}
export function allowedOrigin(origin, extra = "") {
  try {
    const url = new URL(origin);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
        origin === extra)
    );
  } catch {
    return false;
  }
}
