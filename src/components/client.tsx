"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Check, AlertCircle } from "lucide-react";
import { searchAction, themeAction, type Hit, type Result } from "@/app/actions";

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

/** A button that runs a server action, optionally after confirmation. */
export function ActionButton({ action, confirm, confirmLabel = "Eliminar", className = "btn", children, label }: {
  action: () => Promise<Result>; confirm?: string; confirmLabel?: string; className?: string; children: React.ReactNode; label?: string;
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
            <button className="btn btn-danger" onClick={go}>{confirmLabel}</button>
          </form>
        </dialog>
      )}
    </>
  );
}

/** Phone photos are several MB and the avatar loads on every page, so it is scaled down before upload. */
async function shrinkPhoto(e: React.FormEvent<HTMLFormElement>) {
  const input = e.target as HTMLInputElement;
  const file = input.name === "photo" && input.files?.[0];
  if (!file) return;
  try {
    const image = await createImageBitmap(file); // applies the camera's rotation
    const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff"; // JPEG has no transparency
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
    if (!blob || blob.size >= file.size) return;
    const list = new DataTransfer();
    list.items.add(new File([blob], "foto.jpg", { type: blob.type }));
    input.files = list.files;
  } catch {
    // Not an image the browser can read: send it as chosen and let the server explain.
  }
}

export function ActionForm({ action, children, submit = "Guardar", className = "", danger }: {
  action: (prev: Result | null, form: FormData) => Promise<Result>; children: React.ReactNode; submit?: string; className?: string; danger?: boolean;
}) {
  const done = useResult();
  const [state, run, pending] = useActionState(action, null);
  const values = useRef<FormData | null>(null);
  const form = useRef<HTMLFormElement>(null);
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
    <form ref={form} onChange={shrinkPhoto} action={(data) => { values.current = data; run(data); }} className={className}>
      {children}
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
] as const;

/** Theme swatches: the colour changes on the tap itself. */
export function ThemePicker({ value }: { value: string }) {
  const [theme, setTheme] = useState(value);
  const [, start] = useTransition();
  const done = useResult();
  const pick = (next: string) => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    start(async () => done(await themeAction(next)));
  };
  return (
    <fieldset className="col-span-full">
      <legend className="label">Tema (muda ao tocar)</legend>
      <div className="grid grid-cols-4 gap-2">
        {THEMES.map(([key, label, bg, accent]) => (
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
