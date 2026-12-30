"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { coupleAction, coupleForm, surpriseAction } from "@/app/actions";
import { toast } from "./client";

type Scene = { frame: (seconds: number) => void; dispose: () => void };
type Drawn = NonNullable<Awaited<ReturnType<typeof surpriseAction>>["pick"]>;

const REVEAL = 4.8; // seconds into the animation when the card comes out
const END = 9;

/** A velvet box that bursts open and hands over one position, which can then be proposed. */
export function SurpriseBox({ partner }: { partner: string }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const frame = useRef(0);
  const [pick, setPick] = useState<Drawn | null>(null);
  const [playing, setPlaying] = useState(false);
  const [image, setImage] = useState(0); // bumps the address after an upload
  const [pending, start] = useTransition();
  const last = useRef("");

  useEffect(() => {
    let gone = false;
    // three.js is only downloaded by whoever opens this page.
    import("./box-scene").then(({ boxScene }) => {
      if (gone || !host.current) return;
      scene.current = boxScene(host.current);
      scene.current.frame(0);
    }).catch(() => {}); // no WebGL: the box still draws, without the show
    return () => { gone = true; cancelAnimationFrame(frame.current); scene.current?.dispose(); scene.current = null; };
  }, []);

  const open = () => {
    if (playing) return;
    setPlaying(true);
    setPick(null);
    start(async () => {
      const { result, pick: drawn } = await surpriseAction(last.current);
      if (!drawn) { setPlaying(false); return void (!result.ok && toast(result)); }
      last.current = drawn.id;
      const still = !scene.current || matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (still) { scene.current?.frame(END); setPick(drawn); setPlaying(false); return; }
      const from = performance.now();
      let shown = false;
      cancelAnimationFrame(frame.current);
      const step = (now: number) => {
        const t = Math.max(0, (now - from) / 1000);
        scene.current?.frame(t);
        if (t > REVEAL && !shown) { shown = true; setPick(drawn); setPlaying(false); }
        if (t < END) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    });
  };

  const upload = (file: File) => start(async () => {
    const form = new FormData();
    form.set("what", "image"); form.set("pickId", pick!.id); form.set("file", file);
    const result = await coupleForm(form);
    if (!result.ok) return toast(result);
    setPick({ ...pick!, image: true });
    setImage((n) => n + 1);
  });

  const button = "w-full rounded-2xl py-2.5 text-sm font-semibold transition-transform active:scale-[0.97]";
  return (
    <div className="relative h-[580px] overflow-hidden rounded-[1.5rem] border border-[#c9a15f] bg-[#14070c]">
      <div ref={host} className="absolute inset-0" />
      <button type="button" onClick={open} disabled={playing || !!pick} aria-label="Descobre a surpresa: abrir a caixa" className="absolute inset-0 w-full" />
      <p className={`pointer-events-none absolute inset-x-0 top-24 text-center font-serif text-3xl italic text-[#f3d49a] transition-opacity duration-500 ${playing || pick ? "opacity-0" : ""}`}>Descobre a surpresa...</p>
      <p aria-live="polite" className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-xs text-[#e0bab3]">{pick ? "" : playing ? "Há qualquer coisa lá dentro…" : "Toca na caixa"}</p>
      {pick && (
        <div className="surprise-card absolute inset-x-6 top-4 max-h-[550px] overflow-y-auto rounded-3xl border-2 border-[#e8b464] bg-[#fbeee6] p-3 text-center text-[#3a1220]">
          {pick.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- private, authenticated file
            <img src={`/api/a-dois/${pick.id}?v=${image}`} alt={pick.name} className="mx-auto h-44 w-full rounded-xl bg-white object-contain" />
          ) : (
            <label className="grid h-32 cursor-pointer place-items-center rounded-xl border border-dashed border-[#b4677a] text-sm text-[#7a3a4b]">
              {pending ? "A enviar…" : "Juntar a vossa imagem"}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" disabled={pending}
                onChange={(e) => { const file = e.target.files?.[0]; if (file) upload(file); }} />
            </label>
          )}
          <p className="mt-2 font-serif text-2xl">{pick.name}</p>
          {pick.note && <p className="text-sm text-[#7a3a4b]">{pick.note}</p>}
          <button type="button" className={`${button} mt-3 bg-[#8e2f45] text-[#fbeee6]`} disabled={pending}
            onClick={() => start(async () => { const result = await coupleAction("ask", pick.id); if (!result.ok) toast(result); })}>Propor a {partner}</button>
          <button type="button" className={`${button} mt-2 border border-[#8e2f45] text-[#6d1c30]`} disabled={pending} onClick={open}>Abrir outra vez</button>
        </div>
      )}
    </div>
  );
}
