"use client";

import { useEffect, useRef, useState } from "react";

type Show = { play: (fresh: boolean, revealed: () => void) => void; dispose: () => void };

/** The heart in its ring. With `onTap` it is a button. */
export function HeartRing({ onTap, disabled, label }: { onTap?: () => void; disabled?: boolean; label?: string }) {
  const host = useRef<HTMLSpanElement>(null);
  const tap = useRef<() => void>(() => {});
  const [flat, setFlat] = useState(false); // no WebGL

  useEffect(() => {
    let gone = false, dispose = () => {};
    // three.js is only downloaded by whoever opens this page.
    import("./ring-scene").then(({ ringScene }) => {
      if (gone || !host.current) return;
      const scene = ringScene(host.current);
      tap.current = scene.tap;
      dispose = scene.dispose;
    }).catch(() => setFlat(true));
    return () => { gone = true; tap.current = () => {}; dispose(); };
  }, []);

  const stage = <span ref={host} className="grid h-[290px] w-full place-items-center">{flat && <span className="text-6xl text-[#e8b464]">♡</span>}</span>;
  if (!onTap) return <div aria-hidden="true">{stage}</div>;
  return (
    <button type="button" aria-label={label} disabled={disabled} className="block w-full"
      onClick={() => { tap.current(); onTap(); }}>{stage}</button>
  );
}

/**
 * What happens on "Aceito": two hearts for "Hoje apetece-me", the heart of flame for a proposal out
 * of the box. It plays in full the first time this phone sees it; a tap plays it again.
 */
export function Accepted({ box, seenKey, onLit, onReveal }: { box: boolean; seenKey: string; onLit: () => void; onReveal: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const show = useRef<Show | null>(null);
  const call = useRef({ onLit, onReveal });
  useEffect(() => { call.current = { onLit, onReveal }; });

  useEffect(() => {
    let gone = false, lit: ReturnType<typeof setTimeout> | undefined;
    const reveal = () => { call.current.onLit(); call.current.onReveal(); };
    const load = box ? import("./fire-scene").then((m) => m.fireScene) : import("./pair-scene").then((m) => m.pairScene);
    load.then((make) => {
      if (gone || !host.current) return;
      show.current = make(host.current);
      if (!show.current) return reveal();
      let fresh = true;
      try { fresh = localStorage.getItem("adois-aceite") !== seenKey; } catch {}
      lit = setTimeout(() => call.current.onLit(), fresh ? (box ? 1400 : 1800) : 0);
      show.current.play(fresh, () => {
        call.current.onReveal();
        try { localStorage.setItem("adois-aceite", seenKey); } catch {}
      });
    }).catch(reveal);
    return () => { gone = true; clearTimeout(lit); show.current?.dispose(); show.current = null; };
  }, [box, seenKey]);

  return (
    <div ref={host} aria-hidden="true" onClick={() => show.current?.play(true, () => call.current.onReveal())}
      className={`relative isolate w-full cursor-pointer bg-[#0d0508] ${box ? "h-[400px]" : "h-[300px]"}`} />
  );
}
