/** What the hearts share: the soft studio lights, the ruby and the gold, and the heart's shape. */
import * as T from "three";

export const col = (hex: number) => new T.Color(hex).convertSRGBToLinear();

export function renderer(host: HTMLElement, width: number, height: number) {
  const R = new T.WebGLRenderer({ antialias: true, alpha: true });
  R.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  R.setSize(width, height);
  R.outputEncoding = T.sRGBEncoding;
  R.toneMapping = T.ACESFilmicToneMapping;
  host.appendChild(R.domElement);
  return R;
}

/** Lights painted on a sphere around the jewel, so no reflection has a hard edge. */
export function studio(R: T.WebGLRenderer, scene: T.Scene) {
  const lights = [[-4, 5, 5, 0xfff4e2, 4.2, 28], [6, 1.5, 2, 0xffd9a0, 1.7, 18], [-6, -1, 0, 0xb0465a, 1.6, 6], [2, -6, 2, 0xe8b464, 1.2, 8], [1, 7, -1, 0xffe8d0, 1.6, 10]] as const;
  const sum = lights.map(([x, y, z, c, i, k]) => {
    const d = new T.Vector3(x, y, z).normalize(), q = col(c).multiplyScalar(i);
    return `c+=vec3(${q.r.toFixed(4)},${q.g.toFixed(4)},${q.b.toFixed(4)})*pow(max(dot(n,vec3(${d.x.toFixed(4)},${d.y.toFixed(4)},${d.z.toFixed(4)})),0.),${k}.);`;
  }).join("");
  const env = new T.Scene();
  env.add(new T.Mesh(new T.SphereGeometry(10, 64, 48), new T.ShaderMaterial({
    side: T.BackSide,
    vertexShader: "varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 v;void main(){vec3 n=normalize(v),c=vec3(.014,.004,.007);${sum}gl_FragColor=vec4(c,1.);\n#include <encodings_fragment>\n}`,
  })));
  const pmrem = new T.PMREMGenerator(R);
  scene.environment = pmrem.fromScene(env, 0.03).texture;
  pmrem.dispose();
  const sun = new T.DirectionalLight(0xfff0dc, 0.7);
  sun.position.set(-3, 4, 5);
  scene.add(sun);
}

/** A sphere pushed out to the implicit heart surface, centred on its bounding box. */
export function heartShape() {
  const f = (x: number, y: number, z: number) => x * x + 1.9 * z * z + y * y - 1 - 1.08 * y * Math.cbrt(x * x + 0.1125 * z * z + 0.006);
  const g = new T.SphereGeometry(1, 180, 150);
  const p = g.attributes.position as T.BufferAttribute, n = g.attributes.normal as T.BufferAttribute;
  const d = new T.Vector3(), m = new T.Vector3(), e = 1e-4;
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    let lo = 0, hi = 2;
    for (let k = 0; k < 30; k++) { const r = (lo + hi) / 2; if (f(d.x * r, d.y * r, d.z * r) < 0) lo = r; else hi = r; }
    d.multiplyScalar(lo);
    m.set(f(d.x + e, d.y, d.z) - f(d.x - e, d.y, d.z), f(d.x, d.y + e, d.z) - f(d.x, d.y - e, d.z), f(d.x, d.y, d.z + e) - f(d.x, d.y, d.z - e)).normalize();
    p.setXYZ(i, d.x, d.y, d.z);
    n.setXYZ(i, m.x, m.y, m.z);
  }
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox!.getCenter(new T.Vector3()).y, 0);
  return g;
}

export const ruby = (color = 0x970d30) => new T.MeshPhysicalMaterial({ color: col(color), metalness: 0.45, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.3, emissive: col(0x22000a) });
export const goldMetal = () => new T.MeshPhysicalMaterial({ color: col(0xe2ab5e), metalness: 1, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.5, emissive: col(0x3a2206) });

export const beatAt = (t: number, at: number) => Math.exp(-Math.pow((t - at) * 10, 2));
export const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs `draw` every frame while the host is on screen. Returns how to stop. */
export function loop(host: HTMLElement, draw: (seconds: number) => void) {
  let id = 0, last = 0, visible = true;
  const tick = (now: number) => { draw(last ? Math.min((now - last) / 1000, 0.05) : 0); last = now; id = visible ? requestAnimationFrame(tick) : 0; };
  const watch = new IntersectionObserver(([entry]) => {
    visible = entry!.isIntersecting;
    if (visible && !id) { last = 0; id = requestAnimationFrame(tick); }
  });
  watch.observe(host);
  id = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(id); watch.disconnect(); };
}

export function dispose(R: T.WebGLRenderer, scene: T.Scene) {
  scene.traverse((o) => {
    const mesh = o as T.Mesh;
    mesh.geometry?.dispose();
    for (const m of [mesh.material].flat()) m?.dispose();
  });
  scene.environment?.dispose();
  R.dispose();
  R.forceContextLoss();
  R.domElement.remove();
}
