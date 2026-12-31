"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Check, AlertCircle, ScanFace } from "lucide-react";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { passkeyLoginAction, passkeyLoginOptionsAction, passkeyRegisterAction, passkeyRegisterOptionsAction, lookAction, searchAction, themeAction, type Hit, type Result } from "@/app/actions";

export function toast(r: Result) {
  window.dispatchEvent(new CustomEvent("app-toast", { detail: r }));
}

let toastId = 0;
export function Toaster() {
  const [items, setItems] = useState<(Result & { n: number })[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const item = { ...(e as CustomEvent<Result>).detail, n: ++toastId };
      setItems((x) => [...x, item]);
      setTimeout(() => setItems((x) => x.filter((i) => i.n !== item.n)), 4500);
    };
    window.addEventListener("app-toast", on);
    return () => window.removeEventListener("app-toast", on);
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-24 z-50 flex flex-col items-center gap-2 lg:bottom-6">
      {items.map((i) => (
        <div key={i.n} role="status" className="card rise flex items-center gap-2 !py-3 text-sm">
          {i.ok ? <Check size={16} className="text-sage-deep" /> : <AlertCircle size={16} className="text-danger" />}
          {i.message}
        </div>
      ))}
    </div>
  );
}

function useResult() {
  const router = useRouter();
  return (r: Result) => {
    toast(r);
    if (r.ok && r.to) router.push(r.to);
  };
}

/** Runs a Face ID exchange: ask the server, let the phone sign, send the answer back. */
async function passkeyExchange<O extends object, R>(ask: () => Promise<Result & { options?: O | undefined }>, sign: (options: O) => Promise<R>, send: (answer: R) => Promise<Result>): Promise<Result | null> {
  if (!window.PublicKeyCredential) return { ok: false, message: "O Face ID precisa de HTTPS. Abre a aplicação pelo teu domínio." };
  const asked = await ask();
  if (!asked.ok || !asked.options) return asked;
  try {
    return await send(await sign(asked.options));
  } catch (e) {
    const name = (e as Error).name;
    if (name === "NotAllowedError" || name === "AbortError") return null; // closed by the user
    return { ok: false, message: name === "InvalidStateError" ? "Este dispositivo já tem o Face ID ativado." : "O Face ID não está disponível neste momento." };
  }
}

export function PasskeyLogin() {
  const [pending, start] = useTransition();
  const done = useResult();
  return (
    <button type="button" className="btn w-full justify-center" disabled={pending} onClick={() => start(async () => {
      const result = await passkeyExchange(passkeyLoginOptionsAction, (optionsJSON) => startAuthentication({ optionsJSON }), passkeyLoginAction);
      if (result) done(result);
    })}><ScanFace size={16} />{pending ? "Um momento…" : "Entrar com Face ID"}</button>
  );
}

export function PasskeyActivate() {
  const [pending, start] = useTransition();
  const [password, setPassword] = useState("");
  const done = useResult();
  return (
    <form className="grid gap-3" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const result = await passkeyExchange(() => passkeyRegisterOptionsAction(password), (optionsJSON) => startRegistration({ optionsJSON }), passkeyRegisterAction);
        if (result) done(result);
        if (result?.ok) setPassword("");
      });
    }}>
      <div>
        <label className="label" htmlFor="passkey-password">Palavra-passe atual</label>
        <input id="passkey-password" type="password" className="input" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div className="flex justify-end"><button className="btn btn-primary" disabled={pending}><ScanFace size={16} />{pending ? "Um momento…" : "Ativar Face ID"}</button></div>
    </form>
  );
}

/** A button that runs a server action, optionally after confirmation. */
export function ActionButton({ action, confirm, confirmLabel = "Eliminar", confirmClass = "btn-danger", className = "btn", children, label }: {
  action: () => Promise<Result>; confirm?: string; confirmLabel?: string; confirmClass?: string; className?: string; children: React.ReactNode; label?: string;
}) {
  const [pending, start] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);
  const done = useResult();
  const go = () => start(async () => done(await action()));
  return (
    <>
      <button type="button" className={className} disabled={pending} aria-label={label} title={label}
        onClick={() => (confirm ? dialog.current?.showModal() : go())}>{children}</button>
      {confirm && (
        <dialog ref={dialog}>
          <p className="mb-5 text-sm">{confirm}</p>
          <form method="dialog" className="flex justify-end gap-2">
            <button className="btn">Cancelar</button>
            <button className={`btn ${confirmClass}`} onClick={go}>{confirmLabel}</button>
          </form>
        </dialog>
      )}
    </>
  );
}

type Picked = { input: HTMLInputElement; image: ImageBitmap };
type Crop = { x: number; y: number; zoom: number }; // centre of the square, in image pixels

/** Draws the chosen square of the photo, keeping it inside the image. Returns the clamped crop. */
function drawCrop(canvas: HTMLCanvasElement, image: ImageBitmap, crop: Crop) {
  const side = Math.min(image.width, image.height) / crop.zoom;
  const clamp = (v: number, max: number) => Math.min(Math.max(v, side / 2), max - side / 2);
  const next = { ...crop, x: clamp(crop.x, image.width), y: clamp(crop.y, image.height) };
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff"; // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, next.x - side / 2, next.y - side / 2, side, side, 0, 0, canvas.width, canvas.height);
  return next;
}

/**
 * Drag and zoom the chosen photo. What is inside the circle is what gets uploaded, at most 1024 px,
 * since the avatar loads on every page and phone photos are several MB.
 */
function PhotoCrop({ input, image, close }: Picked & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const used = useRef(false);
  const [crop, setCrop] = useState<Crop>({ x: image.width / 2, y: image.height / 2, zoom: 1 });

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { drawCrop(canvas.current!, image, crop); }, [image, crop]);

  const move = (dx: number, dy: number) => setCrop((c) => {
    const perPixel = Math.min(image.width, image.height) / c.zoom / canvas.current!.clientWidth;
    return drawCrop(canvas.current!, image, { ...c, x: c.x - dx * perPixel, y: c.y - dy * perPixel });
  });

  async function use() {
    const size = Math.round(Math.min(1024, Math.min(image.width, image.height) / crop.zoom));
    const out = Object.assign(document.createElement("canvas"), { width: size, height: size });
    drawCrop(out, image, crop);
    const blob = await new Promise<Blob | null>((done) => out.toBlob(done, "image/jpeg", 0.88));
    if (blob) {
      const list = new DataTransfer();
      list.items.add(new File([blob], "foto.jpg", { type: blob.type }));
      input.files = list.files;
      used.current = true;
    }
    dialog.current?.close();
  }

  return (
    // Closing any other way (Cancel, Escape) leaves no photo chosen.
    <dialog ref={dialog} onClose={() => { if (!used.current) input.value = ""; close(); }}>
      <p className="mb-1 font-semibold">Ajustar a fotografia</p>
      <p className="mb-4 text-sm text-muted">Arrasta para posicionar e usa o controlo para ampliar.</p>
      <canvas ref={canvas} width={512} height={512} tabIndex={0} aria-label="Pré-visualização da fotografia. Usa as setas para mover."
        className="mx-auto block aspect-square w-64 max-w-full cursor-grab touch-none rounded-full border border-line"
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!drag.current) return; move(e.clientX - drag.current.x, e.clientY - drag.current.y); drag.current = { x: e.clientX, y: e.clientY }; }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onKeyDown={(e) => {
          const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
          if (step) { e.preventDefault(); move(step[0]!, step[1]!); }
        }} />
      <label className="mt-4 flex items-center gap-3 text-sm">
        Ampliar
        <input type="range" min={1} max={4} step={0.01} value={crop.zoom} className="flex-1 accent-[var(--sage-deep)]"
          onChange={(e) => { const zoom = Number(e.target.value); setCrop((c) => drawCrop(canvas.current!, image, { ...c, zoom })); }} />
      </label>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn" onClick={() => dialog.current?.close()}>Cancelar</button>
        <button type="button" className="btn btn-primary" onClick={use}>Usar fotografia</button>
      </div>
    </dialog>
  );
}

export function ActionForm({ action, children, submit = "Guardar", className = "", danger }: {
  action: (prev: Result | null, form: FormData) => Promise<Result>; children: React.ReactNode; submit?: string; className?: string; danger?: boolean;
}) {
  const done = useResult();
  const [state, run, pending] = useActionState(action, null);
  const values = useRef<FormData | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  async function pickPhoto(e: React.FormEvent<HTMLFormElement>) {
    const input = e.target as HTMLInputElement;
    const file = input.name === "photo" && input.files?.[0];
    if (!file) return;
    try {
      setPicked({ input, image: await createImageBitmap(file) }); // applies the camera's rotation
    } catch {
      // Not an image the browser can read: send it as chosen and let the server explain.
    }
  }
  useEffect(() => {
    if (!state) return;
    done(state);
    // React resets the form after an action; put the typed values back on failure.
    if (!state.ok && values.current && form.current)
      for (const el of Array.from(form.current.elements) as HTMLInputElement[]) {
        if (!el.name || el.type === "file" || el.type === "hidden" || el.type === "password") continue;
        if (el.type === "checkbox") el.checked = values.current.has(el.name);
        else el.value = String(values.current.get(el.name) ?? "");
      }
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form ref={form} onChange={pickPhoto} action={(data) => { values.current = data; run(data); }} className={className}>
      {children}
      {picked && <PhotoCrop {...picked} close={() => setPicked(null)} />}
      {state && !state.ok && <p role="alert" className="col-span-full text-sm text-danger">{state.message}</p>}
      <div className="col-span-full flex justify-end">
        <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} disabled={pending}>{pending ? "Um momento…" : submit}</button>
      </div>
    </form>
  );
}

export function GlobalSearch({ compact = false }: { compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      // The shell renders this twice (desktop and mobile); only the visible one answers.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && dialog.current?.parentElement?.offsetParent !== null) {
        e.preventDefault();
        if (!dialog.current?.open) dialog.current?.showModal();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  useEffect(() => {
    let live = true;
    if (q.trim().length < 2) { setHits([]); setBusy(false); return; }
    setBusy(true);
    const t = setTimeout(async () => {
      const r = await searchAction(q);
      if (live) { setHits(r); setBusy(false); }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  const groups = [...new Set(hits.map((h) => h.group))];
  return (
    <div>
      {compact ? (
        <button type="button" className="grid size-10 place-items-center" aria-label="Pesquisar" onClick={() => dialog.current?.showModal()}><Search size={20} /></button>
      ) : (
        <button type="button" className="btn w-full !justify-start !rounded-2xl !bg-side font-normal text-muted" onClick={() => dialog.current?.showModal()}>
          <Search size={17} /> Pesquisar… <kbd className="ml-auto text-xs">⌘K</kbd>
        </button>
      )}
      <dialog ref={dialog} className="!mt-[10vh] !w-[min(36rem,calc(100vw-2rem))]" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <input className="input" autoFocus placeholder="Consultas, medicamentos, documentos…" aria-label="Pesquisar" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-3 max-h-[55vh] overflow-y-auto">
          {busy && <div className="skeleton h-16" />}
          {!busy && q.trim().length > 1 && !hits.length && <p className="p-3 text-sm text-muted">Sem resultados.</p>}
          {!busy && groups.map((g) => (
            <div key={g} className="mb-2">
              <p className="label px-2">{g}</p>
              {hits.filter((h) => h.group === g).map((h) => (
                <Link key={h.href} href={h.href} onClick={() => dialog.current?.close()} className="block rounded-xl px-2 py-2 hover:bg-sage-soft">
                  <span className="block text-sm font-medium">{h.title}</span>
                  <span className="block text-xs text-muted">{h.detail}</span>
                </Link>
              ))}
            </div>
          ))}
        </div>
        <form method="dialog" className="mt-2 text-right"><button className="btn btn-sm">Fechar</button></form>
      </dialog>
    </div>
  );
}

/** value, label, background and accent shown in the swatch */
const THEMES = [
  ["claro", "Claro", "#fbf4ee", "#5b7050"], ["rosa", "Rosa", "#fdf3f4", "#9c5568"], ["verde", "Verde", "#f3f7f0", "#4c7052"],
  ["bege", "Bege", "#f7f1e8", "#7d654c"], ["amarelo", "Amarelo", "#fdf8e8", "#806217"], ["escuro", "Escuro", "#1d1a17", "#9bb198"],
  ["sistema", "Sistema", "linear-gradient(90deg,#fbf4ee 50%,#1d1a17 50%)", "#879b72"],
  ["azul", "Azul", "#f2f6fc", "#35609c"], ["marinho", "Marinho", "#eff1f7", "#243a6b"], ["petroleo", "Petróleo", "#eff6f6", "#1f6369"],
  ["grafite", "Grafite", "#f3f4f5", "#414b57"], ["noite", "Noite", "#111826", "#8fb0e4"],
] as const;

/** value, name, what it is like, and the page, card, title and button colours of its miniature: female first, then male */
const LOOK_CARDS = [
  ["suave", "Suave", "Suave", "Leve e familiar", ["#fbf4ee", "#fff", "#2f2a26", "#5b7050"], ["#f2f6fc", "#fff", "#2f2a26", "#35609c"]],
  ["ouro", "Fio de Ouro", "Linha Fina", "Claro, com linhas finas", ["#fbf4ee", "#fffbf7", "#8f5d17", "#495a40"], ["#f2f6fc", "#fbfdff", "#2f558c", "#2d5080"]],
  ["jardim", "Jardim à Noite", "Montanha à Noite", "Escuro e luxuoso", ["#0c1f1a", "#1b3f36", "#ecd3a0", "#d9b169"], ["#0b1422", "#1c2f4f", "#d3dff0", "#a9c0e2"]],
  ["perola", "Pérola", "Pérola", "Luminoso e moderno", ["linear-gradient(140deg,#dcd3fb,#ffd3dc,#ffe1cf)", "#fff", "#33202f", "#7d2f5c"], ["linear-gradient(140deg,#d6daf8,#c9e2fb,#cdeeed)", "#fff", "#1c2838", "#1f5480"]],
  ["onix", "Ónix", "Ónix", "Laca preta e metal", ["#0b090a", "#2b2020", "#f1cdb9", "#d9a28a"], ["#0a0a0b", "#24211c", "#e8cd9f", "#bf9860"]],
  ["seda", "Seda", "Platina", "Cetim com brilho", ["linear-gradient(140deg,#f6d9d0,#f7efe4,#ffe9c9)", "#fffaf3", "#7a5420", "linear-gradient(135deg,#f3dcae,#c79a55)"], ["linear-gradient(140deg,#cfd8e3,#fff,#dfe3e8)", "#fbfcfd", "#33465a", "linear-gradient(135deg,#dfe6ed,#a5b3c2)"]],
  ["revista", "Revista", "Revista", "Preto e branco, títulos enormes", ["#fff", "#efefec", "#c8321f", "#111"], ["#fff", "#efefec", "#1f3fd0", "#111"]],
  ["mosaico", "Mosaico", "Mosaico", "Blocos de cor viva", ["#fff3ee", "#ffc64d", "#cf4028", "#2f47c9"], ["#eef4f6", "#ffb765", "#14375e", "#12636b"]],
] as const;

/** The overall style: like the colours, it changes on the tap itself. */
export function LookPicker({ value, male }: { value: string; male: boolean }) {
  const [look, setLook] = useState(value);
  const [, start] = useTransition();
  const done = useResult();
  const pick = (next: string) => {
    setLook(next);
    document.documentElement.dataset.look = next;
    start(async () => done(await lookAction(next)));
  };
  return (
    <fieldset className="mb-4">
      <legend className="label">Estilo da app (muda ao tocar)</legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {LOOK_CARDS.map(([key, her, his, about, forHer, forHim]) => {
          const [page, card, title, button] = male ? forHim : forHer;
          return (
            <label key={key} className={`cursor-pointer rounded-2xl border p-2 text-center text-xs has-[:focus-visible]:outline-2 ${look === key ? "border-sage-deep ring-1 ring-sage-deep" : "border-line"}`}>
              <input type="radio" name="look" value={key} checked={look === key} onChange={() => pick(key)} className="sr-only" />
              <span aria-hidden className="mb-2 block space-y-1.5 rounded-xl border border-line p-2.5" style={{ background: page }}>
                <span className="block h-2 w-3/5 rounded-full" style={{ background: title }} />
                <span className="grid grid-cols-2 gap-1.5">
                  <span className="h-6 rounded-md" style={{ background: card }} /><span className="h-6 rounded-md" style={{ background: ["perola", "mosaico", "seda"].includes(key) ? button : card }} />
                </span>
                <span className="mx-auto block h-2.5 w-3/5 rounded-full" style={{ background: button }} />
              </span>
              <strong className="block text-sm font-semibold">{male ? his : her}</strong>
              <span className="text-muted">{about}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Theme swatches: the colour changes on the tap itself. */
export function ThemePicker({ value, offered }: { value: string; offered: readonly string[] }) {
  const [theme, setTheme] = useState(value);
  const [, start] = useTransition();
  const done = useResult();
  const pick = (next: string) => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    start(async () => done(await themeAction(next)));
  };
  return (
    <fieldset className="theme-picker col-span-full">
      <legend className="label">Tema (muda ao tocar)</legend>
      <div className="grid grid-cols-4 gap-2">
        {THEMES.filter(([key]) => offered.includes(key)).map(([key, label, bg, accent]) => (
          <label key={key} className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-2 text-xs has-[:focus-visible]:outline-2 ${theme === key ? "border-sage-deep font-bold" : "border-line"}`}>
            <input type="radio" name="theme" value={key} checked={theme === key} onChange={() => pick(key)} className="sr-only" />
            <span aria-hidden className="grid size-9 place-items-center rounded-full border border-line" style={{ background: bg }}>
              <span className="size-4 rounded-full" style={{ background: accent }} />
            </span>
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
