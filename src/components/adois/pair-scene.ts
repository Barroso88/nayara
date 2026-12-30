/** "Hoje apetece-me" accepted: two hearts meet, a gold ring opens round them and they beat together. */
import * as T from "three";
import { beatAt, col, dispose, goldMetal, heartShape, loop, renderer, ruby, still, studio } from "./ruby";

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

export function pairScene(host: HTMLElement) {
  const W = host.clientWidth || 320, H = host.clientHeight || 300;
  const R = renderer(host, W, H);
  const S = new T.Scene(), C = new T.PerspectiveCamera(30, W / H, 0.1, 40);
  C.position.set(0, 0, Math.max(9.4, 2.5 / (Math.tan(Math.PI / 12) * Math.min(1, W / H))));
  studio(R, S);

  const g = heartShape();
  g.translate(0, -0.12, 0);
  const red = ruby(), gold = goldMetal();
  const a = new T.Mesh(g, red), b = new T.Mesh(g, ruby(0xb03454)), band = new T.Mesh(new T.TorusGeometry(2.25, 0.085, 64, 320), gold);
  S.add(a, b, band);

  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!, gradient = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,245,220,1)"); gradient.addColorStop(0.25, "rgba(255,210,150,.5)"); gradient.addColorStop(1, "rgba(255,200,140,0)");
  x.fillStyle = gradient; x.fillRect(0, 0, 128, 128);
  const glow = new T.CanvasTexture(c);
  const flash = new T.Sprite(new T.SpriteMaterial({ map: glow, color: col(0xffffff), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
  flash.position.z = 1.2;
  S.add(flash);

  const burst = Array.from({ length: 46 }, (_, i) => {
    const mesh = new T.Mesh(g, i % 3 ? red : gold), angle = Math.random() * 6.28, speed = 1.6 + Math.random() * 3.2;
    mesh.visible = false;
    S.add(mesh);
    return { mesh, x: Math.cos(angle) * speed, y: Math.sin(angle) * speed + 1, size: 0.05 + Math.random() * 0.09, phase: Math.random() * 6 };
  });

  const frame = (t: number) => {
    const k = easeOut(clamp(t / 1.8)), meet = t - 1.8, radius = 3.6 * (1 - k), angle = Math.PI * 1.5 * (1 - k);
    const beat = meet > 0 ? 0.06 * beatAt(meet % 1.2, 0.15) + 0.04 * beatAt(meet % 1.2, 0.4) : 0;
    for (const [heart, side] of [[a, -1], [b, 1]] as const) {
      heart.position.set(side * (0.72 + radius) * Math.cos(angle), side * (0.72 + radius) * Math.sin(angle) * 0.45, side * 0.12);
      heart.scale.setScalar(0.82 * (1 + beat));
      heart.rotation.set(0, (1 - k) * side * 6.283, side * 0.24 * k);
    }
    const open = easeOut(clamp((t - 1.5) / 0.8));
    band.visible = open > 0;
    band.scale.setScalar(0.55 + 0.45 * open);
    band.rotation.y = meet > 0 ? Math.sin(meet * 0.8) * 0.18 : 0;
    flash.material.opacity = meet > 0 ? clamp(1 - meet / 0.7) : 0;
    flash.scale.setScalar(1 + meet * 10);
    for (const q of burst) {
      q.mesh.visible = meet > 0 && meet < 2.4;
      if (!q.mesh.visible) continue;
      const e = (1 - Math.exp(-2.2 * meet)) / 2.2;
      q.mesh.position.set(q.x * e, q.y * e - 0.45 * meet * meet, 0.8);
      q.mesh.scale.setScalar(q.size * (1 - meet / 2.4));
      q.mesh.rotation.set(meet * 2 + q.phase, meet * 3, q.phase);
    }
    R.render(S, C);
  };

  let time = 0, stop = () => {};
  return {
    /** From the start, or (already seen) with the two together. `revealed` fires when the result may show. */
    play(fresh: boolean, revealed: () => void) {
      stop();
      time = fresh && !still() ? 0 : 4.4;
      let told = false;
      const draw = (dt: number) => {
        time += dt;
        frame(time);
        if (!told && time > 3) { told = true; revealed(); }
      };
      draw(0);
      stop = still() ? () => {} : loop(host, draw);
    },
    dispose() { stop(); glow.dispose(); dispose(R, S); },
  };
}
