/** The ruby heart inside its gold ring: the "Hoje apetece-me" button, and the wait for an answer. */
import * as T from "three";
import { beatAt, dispose, goldMetal, heartShape, loop, renderer, ruby, still, studio } from "./ruby";

export function ringScene(host: HTMLElement) {
  const W = host.clientWidth || 320, H = host.clientHeight || 290;
  const R = renderer(host, W, H);
  const S = new T.Scene(), C = new T.PerspectiveCamera(30, W / H, 0.1, 30);
  C.position.set(0, 0, Math.max(7.9, 2.05 / (Math.tan(Math.PI / 12) * Math.min(1, W / H))));
  studio(R, S);

  // Centre of the smallest circle round the outline: the same clearance at both lobes and at the tip.
  const g = heartShape(), p = g.attributes.position as T.BufferAttribute;
  let far = Infinity, cy = 0;
  for (let c = -0.3; c <= 0.3; c += 0.004) {
    let r = 0;
    for (let i = 0; i < p.count; i += 3) r = Math.max(r, Math.hypot(p.getX(i), p.getY(i) - c));
    if (r < far) { far = r; cy = c; }
  }
  g.translate(0, -cy, 0);

  const heart = new T.Mesh(g, ruby()), band = new T.Mesh(new T.TorusGeometry(1.8, 0.085, 64, 320), goldMetal());
  S.add(heart, band);

  const calm = still();
  let time = 0, tapped = -9;
  const draw = (dt: number) => {
    if (!calm) time += dt;
    const b = time % 1.5, since = time - tapped;
    const hit = !calm && since < 1.4 ? Math.exp(-since * 3.5) * Math.cos(since * 15) : 0, sway = Math.sin(time * 0.6) * 0.24;
    heart.scale.setScalar(1.1 * (1 + (calm ? 0 : 0.045 * beatAt(b, 0.2) + 0.03 * beatAt(b, 0.46)) + 0.12 * hit));
    heart.rotation.y = sway;
    band.rotation.y = sway * 0.45;
    band.scale.setScalar(1 + 0.025 * hit);
    R.render(S, C);
  };
  draw(0);
  const stop = calm ? () => {} : loop(host, draw);
  return { tap: () => { tapped = time; }, dispose: () => { stop(); dispose(R, S); } };
}
