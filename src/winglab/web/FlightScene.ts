import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Flight } from "./Field";
import { courseObjects } from "./CourseObjects";
import type { Course, CoursePose } from "../shared/course";

export type FlightView = "arena" | "top" | "follow" | "drone";
export interface SimulatorFrame {
  canvas: HTMLCanvasElement;
  at: number;
  flight: CoursePose;
  course: Course;
}
export interface SceneReading {
  flight: Flight;
  view: FlightView;
  trail: boolean;
  reset: number;
  course: Course;
  selected: string;
  visible: boolean;
  cameraActive: boolean;
  onFrame: (frame: SimulatorFrame) => void;
  previewAltitude: number | null;
  paused: boolean;
}

// All scene coordinates use metres; flight commands use centimetres.
export function mountFlightScene(
  host: HTMLElement,
  read: () => SceneReading,
  unavailable: () => void,
) {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
    });
  } catch {
    unavailable();
    return () => {};
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute(
    "aria-label",
    "Interactive 3D drone arena. Drag to orbit and scroll to zoom.",
  );
  renderer.domElement.setAttribute("role", "img");
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2("#0c1933", 0.035);
  const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 65);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;
  controls.enablePan = false;
  controls.minDistance = 2;
  controls.maxDistance = 22;
  controls.minPolarAngle = 0.05;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.target.set(0, 0.5, 0);
  scene.add(new THREE.HemisphereLight("#d3eaff", "#253461", 3));
  const key = new THREE.DirectionalLight("#fff5e8", 4.5);
  key.position.set(1, 8, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {
    left: -5,
    right: 5,
    top: 5,
    bottom: -5,
    near: 0.1,
    far: 20,
  });
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.025;
  scene.add(key);
  const rim = new THREE.DirectionalLight("#559dff", 3);
  rim.position.set(-5, 3, -4);
  scene.add(rim);
  const textures: THREE.Texture[] = [];
  const solid = (color: string, metalness = 0.1, roughness = 0.55) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness });
  const glow = (color: string) =>
    new THREE.MeshBasicMaterial({ color, toneMapped: false });
  function mesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    parent: THREE.Object3D = scene,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  function box(
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    parent: THREE.Object3D = scene,
    x = 0,
    y = 0,
    z = 0,
    radius = 0.025,
  ) {
    return mesh(
      new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 3, h / 3, d / 3)),
      mat,
      parent,
      x,
      y,
      z,
    );
  }
  function ring(
    radius: number,
    thickness: number,
    mat: THREE.Material,
    parent: THREE.Object3D,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const m = mesh(
      new THREE.TorusGeometry(radius, thickness, 8, 64),
      mat,
      parent,
      x,
      y,
      z,
    );
    m.rotation.x = Math.PI / 2;
    return m;
  }
  function label(
    text: string,
    color: string,
    width: number,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
  ) {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 192;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = color;
    ctx.font = "700 100px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 512, 96);
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.push(texture);
    const m = mesh(
      new THREE.PlaneGeometry(width, (width * 192) / 1024),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      parent,
      x,
      y,
      z,
    );
    m.rotation.x = -Math.PI / 2;
    return m;
  }

  // Static calibration deck; editable course objects are attached separately.
  const floor = box(
    6.5,
    0.25,
    6.1,
    solid("#1c3559", 0.2, 0.65),
    scene,
    0,
    -0.15,
    0,
    0.12,
  );
  floor.receiveShadow = true;
  box(
    6.25,
    0.055,
    5.85,
    solid("#244c74", 0.35),
    scene,
    0,
    -0.004,
    0,
    0.08,
  ).receiveShadow = true;
  const edge = glow("#4f9eff");
  for (const x of [-3.05, 3.05])
    box(0.018, 0.018, 5.65, edge, scene, x, 0.033, 0);
  for (const z of [-2.85, 2.85])
    box(6.1, 0.018, 0.018, edge, scene, 0, 0.033, z);
  const gridPoints: number[] = [];
  for (let x = -3; x <= 3.001; x += 0.4)
    gridPoints.push(x, 0.034, -2.8, x, 0.034, 2.8);
  for (let z = -2.8; z <= 2.801; z += 0.4)
    gridPoints.push(-3, 0.034, z, 3, 0.034, z);
  scene.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute(
        "position",
        new THREE.Float32BufferAttribute(gridPoints, 3),
      ),
      new THREE.LineBasicMaterial({
        color: "#8ccaff",
        transparent: true,
        opacity: 0.2,
      }),
    ),
  );
  const pad = new THREE.Group();
  scene.add(pad);
  mesh(
    new THREE.CylinderGeometry(0.69, 0.73, 0.055, 64),
    solid("#102d47"),
    pad,
    0,
    0.06,
    0,
  ).receiveShadow = true;
  const padRing = ring(0.66, 0.015, glow("#68f4dc"), pad, 0, 0.096);
  ring(0.51, 0.009, solid("#66b8ce"), pad, 0, 0.095);
  const hMat = solid("#d0fff5");
  box(0.075, 0.008, 0.35, hMat, pad, -0.1, 0.097);
  box(0.075, 0.008, 0.35, hMat, pad, 0.1, 0.097);
  box(0.2, 0.008, 0.065, hMat, pad, 0, 0.097);
  label("HOME", "#94dccf", 0.65, scene, 0, 0.04, 0.98);
  label("WINGLAB  /  FLIGHT DECK", "#72a3cd", 2.7, scene, 0, 0.04, 2.45);
  const north = mesh(
    new THREE.ConeGeometry(0.085, 0.2, 3),
    glow("#8bbaff"),
    scene,
    0,
    0.04,
    -2.45,
  );
  north.rotation.x = -Math.PI / 2;
  label("N", "#b2d6f9", 0.22, scene, 0, 0.04, -2.68);
  const beaconColors = ["#68f4dc", "#bd9fff", "#ffc17b", "#69b7ff"];
  [
    [-2.75, -2.55],
    [2.75, -2.55],
    [-2.75, 2.55],
    [2.75, 2.55],
  ].forEach(([x, z], i) => {
    box(0.28, 0.07, 0.28, solid("#142c49"), scene, x, 0.07, z);
    box(0.085, 0.52, 0.085, solid("#38516f", 0.65), scene, x, 0.34, z);
    mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.13, 16),
      glow(beaconColors[i]),
      scene,
      x,
      0.62,
      z,
    );
    ring(0.17, 0.012, glow(beaconColors[i]), scene, x, 0.12, z);
  });
  // Back edge ruler gives height a visible scale without enclosing the drone.
  for (const x of [-3.05, 3.05]) {
    box(0.018, 2.1, 0.018, solid("#5c7da0"), scene, x, 1.05, -2.85);
    for (let i = 1; i <= 4; i++)
      box(0.12, 0.012, 0.018, glow("#658daf"), scene, x, i * 0.5, -2.85);
  }
  const guideGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(0, 1, 0),
  ]);
  const altitudeLine = new THREE.Line(
    guideGeo,
    new THREE.LineDashedMaterial({
      color: "#8bdeff",
      dashSize: 0.06,
      gapSize: 0.055,
      transparent: true,
      opacity: 0.7,
    }),
  );
  altitudeLine.computeLineDistances();
  scene.add(altitudeLine);
  const locator = new THREE.Group();
  scene.add(locator);
  ring(0.32, 0.009, glow("#78d8f5"), locator);
  // Contact shadow remains readable even on GPUs with limited shadow filtering.
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 128;
  const shadowCtx = shadowCanvas.getContext("2d")!,
    gradient = shadowCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "#000a");
  gradient.addColorStop(1, "#0000");
  shadowCtx.fillStyle = gradient;
  shadowCtx.fillRect(0, 0, 128, 128);
  const shadowMap = new THREE.CanvasTexture(shadowCanvas);
  textures.push(shadowMap);
  const shadow = mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: shadowMap,
      transparent: true,
      depthWrite: false,
    }),
    scene,
    0,
    0.038,
    0,
  );
  shadow.rotation.x = -Math.PI / 2;

  const drone = new THREE.Group(),
    heading = new THREE.Group(),
    body = new THREE.Group();
  scene.add(drone);
  drone.add(heading);
  heading.add(body);
  body.scale.setScalar(0.5); // Guard span matches the course's padded collision footprint.
  const white = solid("#eff5ff", 0.22, 0.27),
    dark = solid("#142239", 0.45, 0.3),
    metal = solid("#7895b4", 0.65, 0.3);
  box(0.32, 0.13, 0.4, dark, body, 0, 0, 0, 0.045).castShadow = true;
  box(0.34, 0.11, 0.39, white, body, 0, 0.065, -0.015, 0.05).castShadow = true;
  box(0.12, 0.012, 0.15, solid("#a9c3dc"), body, 0, 0.126, 0.02);
  box(0.1, 0.013, 0.022, glow("#78ddff"), body, 0, 0.128, -0.085);
  // Forward camera is on local -Z, matching a zero-degree north heading.
  box(0.17, 0.09, 0.055, dark, body, 0, 0.01, -0.22);
  const lens = mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.018, 24),
    metal,
    body,
    0,
    0.01,
    -0.25,
  );
  lens.rotation.x = Math.PI / 2;
  const glass = mesh(
    new THREE.CylinderGeometry(0.029, 0.029, 0.021, 24),
    solid("#071d38", 0.8, 0.1),
    body,
    0,
    0.01,
    -0.26,
  );
  glass.rotation.x = Math.PI / 2;
  const rotors: THREE.Group[] = [];
  for (const x of [-0.29, 0.29])
    for (const z of [-0.29, 0.29]) {
      const arm = box(
        0.39,
        0.045,
        0.055,
        metal,
        body,
        x * 0.53,
        -0.005,
        z * 0.53,
      );
      arm.rotation.y = x * z > 0 ? -Math.PI / 4 : Math.PI / 4;
      arm.castShadow = true;
      mesh(
        new THREE.CylinderGeometry(0.048, 0.042, 0.1, 20),
        dark,
        body,
        x,
        0,
        z,
      );
      box(0.04, 0.09, 0.045, dark, body, x, -0.09, z);
      ring(0.195, 0.014, dark, body, x, 0.033, z).castShadow = true;
      const rotor = new THREE.Group();
      rotor.position.set(x, 0.07, z);
      body.add(rotor);
      box(0.33, 0.008, 0.034, solid("#abc2dc", 0.3), rotor, 0, 0, 0, 0.012);
      mesh(
        new THREE.CylinderGeometry(0.026, 0.026, 0.025, 16),
        white,
        rotor,
        0,
        0.01,
        0,
      );
      rotors.push(rotor);
      mesh(
        new THREE.SphereGeometry(0.018, 12, 8),
        glow(z < 0 ? "#75eaff" : "#bda3ff"),
        body,
        x,
        -0.01,
        z * 1.12,
      );
    }
  // Ground projection of the completed path; the final segment follows current position.
  const trailData = new Float32Array(304 * 3),
    trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute(
    "position",
    new THREE.BufferAttribute(trailData, 3).setUsage(THREE.DynamicDrawUsage),
  );
  const trail = new THREE.Line(
    trailGeo,
    new THREE.LineBasicMaterial({
      color: "#83ffe1",
      transparent: true,
      opacity: 0.9,
    }),
  );
  trail.frustumCulled = false;
  scene.add(trail);
  let courseModel = courseObjects(read().course, read().selected),
    courseVersion = read().course,
    selection = read().selected;
  scene.add(courseModel.group);
  const sensorCamera = new THREE.PerspectiveCamera(60, 4 / 3, 0.05, 30),
    sensorTarget = new THREE.WebGLRenderTarget(480, 360),
    pixels = new Uint8Array(480 * 360 * 4),
    cameraCanvas = document.createElement("canvas");
  sensorTarget.texture.colorSpace = THREE.SRGBColorSpace;
  cameraCanvas.width = 480;
  cameraCanvas.height = 360;
  const cameraCtx = cameraCanvas.getContext("2d")!,
    cameraImage = cameraCtx.createImageData(480, 360);
  let lastSensor = -Infinity;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let width = 1,
    height = 1,
    frame = 0,
    previous = 0,
    lastView = "",
    lastReset = -1,
    first = true;
  const targetPos = new THREE.Vector3(),
    previousPos = new THREE.Vector3(),
    followTarget = new THREE.Vector3(),
    cameraGoal = new THREE.Vector3();
  function frameArena(view: FlightView) {
    controls.target.set(0, 0.5, 0);
    const direction =
      view === "top"
        ? new THREE.Vector3(0, 1, 0.001)
        : new THREE.Vector3(0.54, 0.57, 0.7).normalize();
    const corners = [-3.3, 3.3].flatMap((x) =>
      [-3.1, 3.1].flatMap((z) =>
        [0, 2.15].map((y) => new THREE.Vector3(x, y, z)),
      ),
    );
    // Fit the full volume to both dimensions, including narrow portrait panels.
    let distance = 8;
    for (; distance < 30; distance += 0.25) {
      camera.position
        .copy(direction)
        .multiplyScalar(distance)
        .add(controls.target);
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
      if (
        corners.every((p) => {
          const v = p.clone().project(camera);
          return Math.abs(v.x) < 0.93 && Math.abs(v.y) < 0.88;
        })
      )
        break;
    }
    controls.maxDistance = Math.max(22, distance * 1.5);
    controls.update();
  }
  const resize = new ResizeObserver(() => {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    frameArena(read().view);
  });
  resize.observe(host);
  function draw(time: number) {
    frame = requestAnimationFrame(draw);
    if (
      document.hidden ||
      read().paused ||
      (!read().visible && !read().cameraActive) ||
      ((!host.clientWidth || !host.clientHeight) && !read().cameraActive)
    ) {
      previous = time;
      return;
    }
    const dt = Math.min(0.05, (time - (previous || time)) / 1000),
      t = reduced.matches ? 0 : time / 1000;
    previous = time;
    const state = read(),
      f = state.flight;
    if (state.course !== courseVersion || state.selected !== selection) {
      courseModel.dispose();
      courseModel = courseObjects(state.course, state.selected);
      scene.add(courseModel.group);
      courseVersion = state.course;
      selection = state.selected;
    }
    if (state.view !== lastView || state.reset !== lastReset) {
      frameArena(state.view);
      lastView = state.view;
      lastReset = state.reset;
    }
    controls.enabled = state.view !== "follow" && state.view !== "drone";
    targetPos.set(
      f.x / 100,
      f.z / 100 + 0.16 + (f.airborne ? Math.sin(t * 3) * 0.012 : 0),
      f.y / 100,
    );
    if (first || reduced.matches) drone.position.copy(targetPos);
    else drone.position.lerp(targetPos, 1 - Math.exp(-18 * dt));
    const vx = (drone.position.x - previousPos.x) / Math.max(dt, 0.016),
      vz = (drone.position.z - previousPos.z) / Math.max(dt, 0.016);
    const yaw = -THREE.MathUtils.degToRad(f.yaw);
    heading.rotation.y = yaw;
    const tilt = reduced.matches || first ? 0 : 0.12;
    body.rotation.x = THREE.MathUtils.lerp(
      body.rotation.x,
      THREE.MathUtils.clamp(
        (vz * Math.cos(yaw) + vx * Math.sin(yaw)) * tilt,
        -0.16,
        0.16,
      ),
      0.15,
    );
    body.rotation.z = THREE.MathUtils.lerp(
      body.rotation.z,
      THREE.MathUtils.clamp(
        (-vx * Math.cos(yaw) + vz * Math.sin(yaw)) * tilt,
        -0.16,
        0.16,
      ),
      0.15,
    );
    previousPos.copy(drone.position);
    first = false;
    rotors.forEach((rotor, i) => {
      rotor.rotation.y = f.airborne ? t * (i % 2 ? 65 : -65) : 0;
    });
    padRing.scale.setScalar(1 + (f.airborne ? 0 : Math.sin(t * 1.7) * 0.015));
    shadow.position.set(drone.position.x, 0.038, drone.position.z);
    shadow.scale.setScalar(0.8 + f.z / 250);
    (shadow.material as THREE.MeshBasicMaterial).opacity =
      0.8 - Math.min(0.4, f.z / 500);
    locator.position.set(drone.position.x, 0.045, drone.position.z);
    locator.visible = f.z > 5;
    altitudeLine.visible = f.z > 5;
    const linePos = guideGeo.getAttribute("position");
    linePos.setXYZ(0, drone.position.x, 0.05, drone.position.z);
    linePos.setXYZ(
      1,
      drone.position.x,
      drone.position.y - 0.08,
      drone.position.z,
    );
    linePos.needsUpdate = true;
    altitudeLine.computeLineDistances();
    altitudeLine.frustumCulled = false;
    trail.visible = state.trail && (f.trail.length > 0 || f.airborne);
    let n = 0;
    const point = (x: number, y: number) => {
      trailData[n++] = x;
      trailData[n++] = 0.05;
      trailData[n++] = y;
    };
    point(0, 0);
    // The runtime includes the next waypoint while interpolating toward it.
    for (const p of f.trail.slice(0, -1)) point(p.x / 100, p.y / 100);
    point(drone.position.x, drone.position.z);
    trailGeo.setDrawRange(0, n / 3);
    trailGeo.getAttribute("position").needsUpdate = true;
    if (state.view === "follow") {
      followTarget.copy(drone.position).add(new THREE.Vector3(0, 0.2, 0));
      cameraGoal
        .set(Math.sin(yaw) * 1.35, 0.9, Math.cos(yaw) * 1.35)
        .add(drone.position);
      camera.position.lerp(
        cameraGoal,
        reduced.matches ? 1 : 1 - Math.exp(-4 * dt),
      );
      controls.target.copy(followTarget);
      camera.lookAt(followTarget);
    } else controls.update();
    const forward = new THREE.Vector3(Math.sin(-yaw), 0, -Math.cos(-yaw));
    const sensorPose = {
      x: f.x,
      y: f.y,
      z: state.previewAltitude ?? f.z,
      yaw: f.yaw,
    };
    sensorCamera.position.set(
      f.x / 100 + forward.x * 0.28,
      sensorPose.z / 100 + 0.23,
      f.y / 100 + forward.z * 0.28,
    );
    sensorCamera.lookAt(
      sensorCamera.position
        .clone()
        .add(forward)
        .add(new THREE.Vector3(0, -Math.tan((8 * Math.PI) / 180), 0)),
    );
    const showScene =
      state.visible && host.clientWidth > 0 && host.clientHeight > 0;
    if (state.cameraActive || state.view === "drone") {
      const visibility = [drone, locator, altitudeLine, trail].map(
        (o) => o.visible,
      );
      [drone, locator, altitudeLine, trail].forEach((o) => (o.visible = false));
      const highlights: THREE.Object3D[] = [];
      courseModel.group.traverse((o) => {
        if (o.name === "course-selection") {
          highlights.push(o);
          o.visible = false;
        }
      });
      if (state.cameraActive && time - lastSensor >= 180) {
        lastSensor = time;
        renderer.setRenderTarget(sensorTarget);
        renderer.render(scene, sensorCamera);
        renderer.readRenderTargetPixels(sensorTarget, 0, 0, 480, 360, pixels);
        for (let row = 0; row < 360; row++)
          cameraImage.data.set(
            pixels.subarray((359 - row) * 480 * 4, (360 - row) * 480 * 4),
            row * 480 * 4,
          );
        cameraCtx.putImageData(cameraImage, 0, 0);
        renderer.setRenderTarget(null);
        renderer.domElement.dataset.cameraHeight = String(sensorPose.z);
        renderer.domElement.dataset.courseItems = String(
          state.course.items.length,
        );
        state.onFrame({
          canvas: cameraCanvas,
          at: Date.now(),
          flight: sensorPose,
          course: state.course,
        });
      }
      if (showScene && state.view === "drone") {
        renderer.setRenderTarget(null);
        renderer.setViewport(0, 0, width, height);
        renderer.clear();
        const vw = Math.min(width, (height * 4) / 3),
          vh = (vw * 3) / 4;
        renderer.setViewport((width - vw) / 2, (height - vh) / 2, vw, vh);
        renderer.render(scene, sensorCamera);
        renderer.setViewport(0, 0, width, height);
      }
      [drone, locator, altitudeLine, trail].forEach(
        (o, i) => (o.visible = visibility[i]),
      );
      highlights.forEach((o) => (o.visible = true));
    }
    if (showScene && state.view !== "drone") renderer.render(scene, camera);
  }
  const lost = (event: Event) => {
    event.preventDefault();
    unavailable();
  };
  renderer.domElement.addEventListener("webglcontextlost", lost);
  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    controls.dispose();
    courseModel.dispose();
    sensorTarget.dispose();
    renderer.domElement.removeEventListener("webglcontextlost", lost);
    const geometries = new Set<THREE.BufferGeometry>(),
      materials = new Set<THREE.Material>();
    scene.traverse((object) => {
      const o = object as THREE.Mesh;
      if (o.geometry) geometries.add(o.geometry);
      if (o.material)
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) =>
          materials.add(m),
        );
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}
