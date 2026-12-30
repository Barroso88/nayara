/** The surprise box: a velvet box that trembles and bursts. `frame(seconds)` draws any moment of it. */
import * as T from "three";

export function boxScene(host: HTMLElement) {
  const R = new T.WebGLRenderer({ antialias: true });
  const W = host.clientWidth || 360, H = host.clientHeight || 580;
  R.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  R.setSize(W, H);
  R.shadowMap.enabled = true;
  R.shadowMap.type = T.PCFSoftShadowMap;
  R.outputEncoding = T.sRGBEncoding;
  R.toneMapping = T.ACESFilmicToneMapping;
  host.appendChild(R.domElement);

  const canvas = (size: number, draw: (x: CanvasRenderingContext2D, s: number) => void) => {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    draw(c.getContext("2d")!, size);
    return new T.CanvasTexture(c);
  };
  const col = (hex: number) => new T.Color(hex).convertSRGBToLinear();
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const cl = (x: number) => Math.min(1, Math.max(0, x));
  const out = (x: number) => 1 - Math.pow(1 - x, 3);
  const io = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

  const S = new T.Scene(), C = new T.PerspectiveCamera(36, W / H, 0.1, 80);
  const bg = canvas(512, (x, s) => {
    const g = x.createRadialGradient(s / 2, s * 0.68, 10, s / 2, s * 0.62, s * 0.75);
    g.addColorStop(0, "#5a2132"); g.addColorStop(0.5, "#26101a"); g.addColorStop(1, "#0c0408");
    x.fillStyle = g; x.fillRect(0, 0, s, s);
  });
  bg.encoding = T.sRGBEncoding;
  S.background = bg;

  // A few bright panels for the satin and the confetti to reflect.
  const room = new T.Scene();
  room.background = new T.Color(0x1a0c10);
  for (const [c, i, x, y, z, s] of [[0xfff1dc, 6, 4, 5, 3, 5], [0xffd2a8, 3, -6, 2, 2, 7], [0xff9fb0, 2, 6, 1, -3, 6], [0xffffff, 4, -2, 7, -1, 3]] as const) {
    const m = new T.Mesh(new T.PlaneGeometry(s, s * 0.6), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  }
  const pmrem = new T.PMREMGenerator(R);
  const env = pmrem.fromScene(room, 0.04);
  S.environment = env.texture;

  const sun = new T.SpotLight(0xfff0dc, 1.1, 40, 0.6, 0.6);
  sun.position.set(-5, 11, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0005;
  S.add(sun, new T.HemisphereLight(0xffe4da, 0x220a12, 0.25));
  const glow = new T.PointLight(0xffb060, 0, 12, 2);
  glow.position.set(0, 1.5, 0);
  S.add(glow);

  const noise = (base: string, amp: number, repeat: number) => {
    const t = canvas(256, (x, s) => {
      x.fillStyle = base; x.fillRect(0, 0, s, s);
      for (let i = 0; i < 14000; i++) {
        x.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${amp})` : `rgba(255,255,255,${amp * 0.6})`;
        x.fillRect(Math.random() * s, Math.random() * s, 1.4, 1.4);
      }
    });
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    return t;
  };
  const grain = noise("#fff", 0.22, 2);
  const velvet = new T.MeshPhysicalMaterial({ color: col(0x6e1129), map: grain, bumpMap: grain, bumpScale: 0.012, roughness: 0.92, envMapIntensity: 0.35 });
  velvet.sheen = col(0xb23a58);
  const inner = new T.MeshStandardMaterial({ color: col(0x2a060f), roughness: 1, envMapIntensity: 0.2 });
  const satin = new T.MeshPhysicalMaterial({ color: col(0xe2ab5e), metalness: 0.85, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.3, side: T.DoubleSide, bumpMap: noise("#888", 0.15, 3), bumpScale: 0.004 });

  const floor = new T.Mesh(new T.PlaneGeometry(60, 60), new T.ShadowMaterial({ opacity: 0.55 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  S.add(floor);

  const rounded = (w: number, h: number, d: number, r: number) => {
    const g = new T.BoxGeometry(w, h, d, 24, 14, 24), p = g.attributes.position!, n = g.attributes.normal!;
    const q = new T.Vector3(), c = new T.Vector3(), m = new T.Vector3(), max = new T.Vector3(w / 2 - r, h / 2 - r, d / 2 - r), min = max.clone().negate();
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p as T.BufferAttribute, i);
      c.copy(q).clamp(min, max);
      m.copy(q).sub(c).normalize();
      q.copy(c).addScaledVector(m, r);
      p.setXYZ(i, q.x, q.y, q.z);
      n.setXYZ(i, m.x, m.y, m.z);
    }
    return g;
  };
  const add = (parent: T.Object3D, g: T.BufferGeometry, mat: T.Material, x = 0, y = 0, z = 0) => {
    const o = new T.Mesh(g, mat);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };

  const box = new T.Group(), lid = new T.Group();
  S.add(box, lid);
  add(box, rounded(2.6, 0.14, 2.6, 0.04), inner, 0, 0.07, 0);
  for (const s of [-1, 1]) {
    add(box, rounded(2.62, 1.62, 0.16, 0.06), velvet, 0, 0.81, s * 1.23);
    add(box, rounded(0.16, 1.62, 2.5, 0.06), velvet, s * 1.23, 0.81, 0);
    add(box, rounded(0.38, 1.62, 0.025, 0.008), satin, 0, 0.81, s * 1.316);
    add(box, rounded(0.025, 1.62, 0.38, 0.008), satin, s * 1.316, 0.81, 0);
  }
  add(lid, rounded(2.8, 0.38, 2.8, 0.09), velvet);
  add(lid, rounded(0.38, 0.4, 2.83, 0.02), satin, 0, 0.002, 0);
  add(lid, rounded(2.83, 0.4, 0.38, 0.02), satin, 0, 0.004, 0);

  /** A strip of satin following a curve: each point is [x, y, z, width factor]. */
  const ribbon = (f: (u: number) => [number, number, number, number], width: number) => {
    const g = new T.PlaneGeometry(1, 1, 60, 8), p = g.attributes.position!, uv = g.attributes.uv!;
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i), v = uv.getY(i) - 0.5, [x, y, z, k] = f(u);
      p.setXYZ(i, x, y + Math.cos(v * Math.PI) * 0.03, z + v * width * k);
    }
    g.computeVertexNormals();
    return g;
  };
  for (const s of [-1, 1]) {
    add(lid, ribbon((u) => { const a = u * Math.PI * 2, h = Math.sin(a / 2); return [s * 1.05 * h, 0.22 + 0.34 * h + 0.3 * Math.sin(a) * h, 0.12 * s * h, 0.55 + 0.45 * h]; }, 0.52), satin);
    add(lid, ribbon((u) => { const a = u * Math.PI * 2, h = Math.sin(a / 2); return [s * 0.62 * h, 0.24 + 0.22 * h + 0.2 * Math.sin(a) * h, -0.3 * s * h, 0.5 + 0.5 * h]; }, 0.36), satin);
    add(lid, ribbon((u) => [s * u * 1.15, 0.24 + 0.1 * Math.sin(u * 9) * (1 - u), u * 0.9 + 0.06 * Math.sin(u * 7), 1], 0.3), satin).rotation.y = -s * 0.1;
  }
  add(lid, new T.SphereGeometry(0.2, 32, 24), satin, 0, 0.3, 0).scale.set(1.15, 0.85, 1);

  const soft = canvas(128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,.45)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  });
  const sprite = (color: number, additive: boolean) => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: soft, color, transparent: true, opacity: 0, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending }));
    S.add(s);
    return s;
  };
  const direction = (slow: number, fast: number, up: number): [number, number, number] => {
    const a = rnd(0, Math.PI * 2), e = rnd(up, 1.45), v = rnd(slow, fast);
    return [Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(a) * Math.cos(e) * v];
  };
  // Position after t seconds, with air drag k and pull g.
  const fly = (v: number[], t: number, k: number, g: number): [number, number, number] => {
    const e = (1 - Math.exp(-k * t)) / k;
    return [v[0]! * e, 1.5 + v[1]! * e - (g * (t - e)) / k, v[2]! * e];
  };

  const flash = sprite(0xfff0d0, true), core = sprite(0xffb45a, true);
  const fire = Array.from({ length: 34 }, (_, i) => ({ s: sprite([0xffd27a, 0xff8a3d, 0xe8455e][i % 3]!, true), v: direction(1, 5, 0.1), size: rnd(0.7, 1.6), life: rnd(0.5, 1.1) }));
  const smoke = Array.from({ length: 22 }, () => ({ s: sprite(0x8a6a70, false), v: direction(0.6, 2.6, 0.3), size: rnd(1, 2), delay: rnd(0, 0.25) }));

  const SPARKS = 520;
  const spark = Array.from({ length: SPARKS }, () => ({ v: direction(4, 15, -0.1), life: rnd(0.6, 2.4), drag: rnd(1.2, 2.4) }));
  const lines = new T.BufferGeometry(), at = new Float32Array(SPARKS * 6), tint = new Float32Array(SPARKS * 6);
  lines.setAttribute("position", new T.BufferAttribute(at, 3));
  lines.setAttribute("color", new T.BufferAttribute(tint, 3));
  const sparks = new T.LineSegments(lines, new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
  sparks.frustumCulled = false;
  S.add(sparks);

  const ring = new T.Mesh(new T.RingGeometry(0.82, 1, 96), new T.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, blending: T.AdditiveBlending, side: T.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  S.add(ring);

  const PIECES = 340;
  const confetti = new T.InstancedMesh(new T.PlaneGeometry(0.14, 0.085), new T.MeshStandardMaterial({ metalness: 0.7, roughness: 0.3, side: T.DoubleSide }), PIECES);
  const shades = [0xe8b464, 0xffe3b0, 0xd9486a, 0xfbeee6, 0x9c2744];
  const piece = Array.from({ length: PIECES }, (_, i) => {
    confetti.setColorAt(i, col(shades[i % 5]!));
    return { v: direction(3, 13, 0.35), drag: rnd(1.6, 2.8), a: rnd(2, 8), b: rnd(1, 7), p: rnd(0, 6.28), fall: rnd(0.45, 0.95) };
  });
  confetti.frustumCulled = false;
  S.add(confetti);
  const dummy = new T.Object3D();

  function frame(t: number) {
    const build = cl(t / 2.8), boom = t - 3.15, live = boom > 0;
    const squash = t > 2.75 && t < 3.15 ? Math.sin(cl((t - 2.75) / 0.4) * 1.5708) : 0;
    const shake = t < 2.75 ? Math.sin(t * (20 + t * 15)) * 0.06 * build * build : 0;
    const recoil = live ? Math.exp(-boom * 6) * Math.cos(boom * 30) * 0.09 : 0;
    box.rotation.z = shake;
    box.position.y = Math.abs(shake) * 1.3;
    box.scale.set(1 + squash * 0.05 + recoil, 1 - squash * 0.08 - recoil, 1 + squash * 0.05 + recoil);

    if (!live) {
      const peek = out(cl((t - 1.9) / 0.8)) * 0.13 * (1 - squash);
      lid.position.set(0, 1.8 * box.scale.y + box.position.y + peek, 0);
      lid.rotation.set(peek * 0.35 * Math.sin(t * 23), 0, shake + peek * 0.3 * Math.sin(t * 17));
    } else {
      // The lid flies off, tumbles and lands beside the box.
      const land = 1.72;
      if (boom < land) {
        lid.position.set(-2.1 * boom, Math.max(0.3, 1.8 + 13 * boom - 7.5 * boom * boom), -1.5 * boom);
        lid.rotation.set((-7.6 * boom) / land, 3 * boom, 6.283 * cl(boom / land));
      } else {
        const a = boom - land, hop = Math.abs(Math.sin(a * 11)) * Math.exp(-a * 5) * 0.6;
        lid.position.set(-3.6 - 0.3 * out(cl(a)), 0.22 + hop, -2.6);
        lid.rotation.set(-7.6 + (7.6 - 6.283) * out(cl(a * 3)), 3 * land, 6.283 + hop * 0.5);
      }
    }

    const beat = Math.pow(Math.max(0, Math.sin(t * (5 + t * 2.5))), 8);
    glow.intensity = live ? 14 * Math.exp(-boom * 4) + 1.6 : build * (0.6 + beat * 3);
    core.position.set(0, 1.8, 0);
    core.scale.setScalar(live ? 2.4 : 2 + beat);
    core.material.opacity = live ? 0.35 + 0.5 * Math.exp(-boom * 3) : t > 1.9 ? 0.18 + 0.25 * beat : 0;
    flash.position.set(0, 2, 1);
    flash.scale.setScalar(live ? 4 + boom * 26 : 1);
    flash.material.opacity = live ? cl(1 - boom / 0.45) : 0;
    for (const f of fire) {
      const a = live ? boom / f.life : 1;
      f.s.material.opacity = a < 1 ? (1 - a) * 0.85 : 0;
      f.s.position.fromArray(fly(f.v, Math.max(0, boom), 3.2, -1));
      f.s.scale.setScalar(f.size * (0.3 + 1.6 * out(cl(a))));
    }
    for (const m of smoke) {
      const a = boom - m.delay;
      m.s.material.opacity = a > 0 ? 0.2 * cl(a / 0.25) * (1 - cl((a - 0.6) / 2.4)) : 0;
      m.s.position.fromArray(fly(m.v, Math.max(0, a), 2.2, -0.9));
      m.s.scale.setScalar(m.size * (0.6 + Math.max(0, a) * 0.9));
    }
    ring.scale.setScalar(0.5 + 9 * out(cl(boom / 0.8)));
    ring.material.opacity = live ? 0.8 * (1 - cl(boom / 0.8)) : 0;

    sparks.visible = confetti.visible = live;
    if (live) {
      spark.forEach((s, i) => {
        const head = fly(s.v, boom, s.drag, 6), tail = fly(s.v, Math.max(0, boom - 0.045), s.drag, 6);
        const f = cl(1 - boom / s.life) * (boom > 0.6 ? 0.6 + 0.4 * Math.sin(boom * 40 + i) : 1);
        head[1] = Math.max(0.03, head[1]);
        tail[1] = Math.max(0.03, tail[1]);
        at.set(head, i * 6);
        at.set(tail, i * 6 + 3);
        tint.set([f, 0.78 * f, 0.38 * f, 0.35 * f, 0.12 * f, 0.03 * f], i * 6);
      });
      lines.attributes.position!.needsUpdate = lines.attributes.color!.needsUpdate = true;
      piece.forEach((c, i) => {
        const e = (1 - Math.exp(-c.drag * boom)) / c.drag;
        const y = 1.5 + c.v[1] * e - c.fall * Math.max(0, boom - e);
        const air = y > 0.04 && boom > 0.4;
        dummy.position.set(c.v[0] * e + (air ? Math.sin(boom * c.a * 0.6 + c.p) * 0.18 : 0), Math.max(0.04 + i * 0.00004, y), c.v[2] * e);
        if (y > 0.04) dummy.rotation.set(c.p + boom * c.a, c.p + boom * c.b * 0.5, c.p + boom * c.b * 0.3);
        else dummy.rotation.set(-1.5708, 0, c.p);
        dummy.updateMatrix();
        confetti.setMatrixAt(i, dummy.matrix);
      });
      confetti.instanceMatrix.needsUpdate = true;
    }

    const z = io(cl(t / 3)), back = live ? io(cl(boom / 1.2)) : 0, kick = live ? Math.exp(-boom * 4.5) * 0.28 : 0;
    C.position.set(3.6 - 1.4 * z + Math.sin(t * 67) * kick, 6.2 - z + 0.9 * back + Math.cos(t * 83) * kick, 11.6 - 2.6 * z + 3 * back);
    C.lookAt(0, 2.3, 0);
    R.render(S, C);
  }

  function dispose() {
    S.traverse((o) => {
      const mesh = o as T.Mesh;
      mesh.geometry?.dispose();
      for (const m of [mesh.material].flat()) m?.dispose();
    });
    env.dispose();
    pmrem.dispose();
    R.dispose();
    R.forceContextLoss();
    R.domElement.remove();
  }

  return { frame, dispose };
}
