import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { COURSE_COLORS, COURSE_KINDS, type Course } from "../shared/course";

export function courseObjects(course: Course, selected: string) {
  const group = new THREE.Group(),
    textures: THREE.Texture[] = [];
  let disposed = false;
  const mat = (color: string, roughness = 0.6) =>
    new THREE.MeshStandardMaterial({ color, roughness });
  function mesh(
    g: THREE.BufferGeometry,
    m: THREE.Material,
    p: THREE.Object3D,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const out = new THREE.Mesh(g, m);
    out.position.set(x, y, z);
    out.castShadow = true;
    out.receiveShadow = true;
    p.add(out);
    return out;
  }
  function box(
    w: number,
    h: number,
    d: number,
    m: THREE.Material,
    p: THREE.Object3D,
    x = 0,
    y = 0,
    z = 0,
  ) {
    return mesh(
      new RoundedBoxGeometry(w, h, d, 2, Math.min(0.035, w / 4, h / 4, d / 4)),
      m,
      p,
      x,
      y,
      z,
    );
  }
  function cylinder(
    r: number,
    h: number,
    m: THREE.Material,
    p: THREE.Object3D,
    x = 0,
    y = 0,
    z = 0,
    top = r,
  ) {
    return mesh(new THREE.CylinderGeometry(top, r, h, 24), m, p, x, y, z);
  }
  for (const item of course.items) {
    const root = new THREE.Group(),
      spec = COURSE_KINDS[item.kind],
      w = (spec.width * item.size) / 100,
      d = (spec.depth * item.size) / 100,
      h = item.height / 100;
    root.position.set(item.x / 100, 0.04, item.y / 100);
    root.rotation.y = (-item.rotation * Math.PI) / 180;
    group.add(root);
    const color = mat(COURSE_COLORS[item.color]),
      dark = mat("#1b2c45"),
      white = mat("#e6eef8"),
      metal = mat("#687f9d", 0.35);
    if (item.kind === "wall") {
      box(w, h, d, color, root, 0, h / 2);
      for (const x of [-w * 0.38, w * 0.38])
        box(0.12, 0.07, 0.5, dark, root, x, 0.03);
      for (const z of [-d / 2 - 0.005, d / 2 + 0.005])
        box(w * 0.86, 0.08, 0.012, white, root, 0, h * 0.76, z);
    } else if (item.kind === "crate") {
      box(w, h, d, color, root, 0, h / 2);
      for (const x of [-w * 0.36, w * 0.36])
        box(0.045, h + 0.008, d + 0.012, dark, root, x, h / 2);
      box(w + 0.012, 0.045, d + 0.012, dark, root, 0, h * 0.72);
    } else if (item.kind === "cone") {
      box(w, 0.055, d, dark, root, 0, 0.027);
      cylinder(w * 0.42, h - 0.05, color, root, 0, h / 2, 0, 0.025);
      cylinder(w * 0.23, 0.08, white, root, 0, h * 0.55, 0, w * 0.17);
    } else if (item.kind === "gate") {
      for (const x of [-w / 2 + 0.07, w / 2 - 0.07]) {
        box(0.14, h, d, color, root, x, h / 2);
        box(0.32, 0.06, 0.46, dark, root, x, 0.03);
      }
      box(w, 0.14, d, color, root, 0, h - 0.07);
      box(w * 0.6, 0.025, d + 0.015, white, root, 0, h - 0.07);
    } else if (item.kind === "target" || item.kind === "image") {
      box(0.5, 0.06, 0.38, dark, root, 0, 0.03);
      box(0.08, Math.max(0.1, h - 0.4), 0.08, metal, root, 0, (h - 0.4) / 2);
      box(
        w + 0.045,
        0.645,
        d,
        item.kind === "image" ? color : dark,
        root,
        0,
        h - 0.3,
      );
      if (item.kind === "target") {
        for (const z of [-d / 2 - 0.005, d / 2 + 0.005]) {
          const disc = mesh(
            new THREE.CircleGeometry(Math.min(w * 0.44, 0.285), 48),
            color,
            root,
            0,
            h - 0.3,
            z,
          );
          if (z < 0) disc.rotation.y = Math.PI;
          const ring = mesh(
            new THREE.TorusGeometry(Math.min(w * 0.29, 0.18), 0.018, 8, 40),
            white,
            root,
            0,
            h - 0.3,
            z * 1.03,
          );
          if (z < 0) ring.rotation.y = Math.PI;
          mesh(
            new THREE.SphereGeometry(0.045, 16, 10),
            white,
            root,
            0,
            h - 0.3,
            z * 1.08,
          );
        }
      } else {
        const pictureMat = new THREE.MeshBasicMaterial({
          color: item.image ? "white" : "#4d6586",
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        const faces: THREE.Mesh[] = [];
        for (const z of [-d / 2 - 0.006, d / 2 + 0.006]) {
          const plane = mesh(
            new THREE.PlaneGeometry(w, 0.6),
            pictureMat,
            root,
            0,
            h - 0.3,
            z,
          );
          if (z < 0) plane.rotation.y = Math.PI;
          faces.push(plane);
        }
        if (item.image) {
          const texture = new THREE.TextureLoader().load(
            item.image,
            (loaded) => {
              if (disposed) loaded.dispose();
              else {
                loaded.colorSpace = THREE.SRGBColorSpace;
                pictureMat.map = loaded;
                pictureMat.needsUpdate = true;
                const ratio = loaded.image.width / loaded.image.height;
                faces.forEach((face) =>
                  face.scale.set(
                    Math.min(1, (0.6 * ratio) / w),
                    Math.min(1, w / ratio / 0.6),
                    1,
                  ),
                );
              }
            },
          );
          textures.push(texture);
        } else {
          box(w * 0.5, 0.025, d + 0.02, white, root, 0, h - 0.3);
          box(0.025, 0.25, d + 0.02, white, root, 0, h - 0.3);
        }
      }
    } else if (item.kind === "person") {
      const bodyH = h * 0.36;
      mesh(
        new THREE.SphereGeometry(h * 0.085, 20, 16),
        mat("#d6a682"),
        root,
        0,
        h * 0.9,
      );
      box(w * 0.8, bodyH, d * 0.8, color, root, 0, h * 0.61);
      for (const x of [-w * 0.22, w * 0.22]) {
        box(w * 0.25, h * 0.42, d * 0.55, dark, root, x, h * 0.23);
        box(w * 0.3, h * 0.06, d * 0.85, white, root, x, h * 0.04, -0.04);
      }
      for (const x of [-w * 0.52, w * 0.52])
        box(w * 0.2, h * 0.33, d * 0.55, color, root, x, h * 0.59);
    } else if (item.kind === "bottle") {
      cylinder(w / 2, h * 0.72, color, root, 0, h * 0.36);
      cylinder(w / 2, h * 0.15, color, root, 0, h * 0.795, 0, w * 0.23);
      cylinder(w * 0.24, h * 0.15, dark, root, 0, h * 0.925);
      cylinder(w * 0.505, h * 0.22, white, root, 0, h * 0.4);
    } else if (item.kind === "ball") {
      const ball = mesh(
        new THREE.SphereGeometry(w / 2, 32, 24),
        color,
        root,
        0,
        h / 2,
      );
      ball.scale.y = h / w;
      for (const a of [0, Math.PI / 2]) {
        const seam = mesh(
          new THREE.TorusGeometry(w * 0.501, 0.009, 6, 48),
          dark,
          root,
          0,
          h / 2,
        );
        seam.rotation.y = a;
        seam.scale.y = h / w;
      }
    } else if (item.kind === "chair") {
      box(w, 0.1, d, color, root, 0, h * 0.46);
      box(w, h * 0.47, 0.08, color, root, 0, h * 0.76, d * 0.4);
      for (const x of [-w * 0.38, w * 0.38])
        for (const z of [-d * 0.38, d * 0.38])
          box(0.05, h * 0.45, 0.05, metal, root, x, h * 0.22, z);
    }
    if (item.id === selected) {
      const line = new THREE.LineSegments(
        new THREE.EdgesGeometry(
          new THREE.BoxGeometry(w + 0.12, h + 0.08, d + 0.12),
        ),
        new THREE.LineBasicMaterial({
          color: "#c2fff0",
          transparent: true,
          opacity: 0.85,
        }),
      );
      line.position.y = h / 2;
      line.name = "course-selection";
      root.add(line);
    }
  }
  return {
    group,
    dispose() {
      disposed = true;
      const materials = new Set<THREE.Material>();
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        if (m.material)
          (Array.isArray(m.material) ? m.material : [m.material]).forEach((v) =>
            materials.add(v),
          );
      });
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      group.removeFromParent();
    },
  };
}
