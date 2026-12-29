"use client";

import { useState, useTransition } from "react";
import { coupleAction, coupleForm } from "@/app/actions";
import { toast } from "./client";

function useAct() {
  const [pending, start] = useTransition();
  const act = (run: () => ReturnType<typeof coupleAction>, done?: () => void) => start(async () => {
    const result = await run();
    if (!result.ok) return toast(result);
    done?.();
  });
  return [pending, act] as const;
}

type Pick = { id: string; kind: string; name: string; note: string; off: boolean; offByMe: boolean; own: boolean; image: boolean };
type Invite = { mine: boolean; answer: "aceito" | "mimos" | "amanha" | null; place: Pick | null; position: Pick | null } | null;

const HERO = "rounded-[1.5rem] border border-[#c9a15f] bg-gradient-to-br from-[#5c1a30] via-[#8e2f45] to-[#b35a4a] p-6 text-center text-white";
const light = "w-full rounded-2xl border border-[#d8b26e] py-2.5 text-sm font-semibold";
const gold = "w-full rounded-2xl bg-[#d8b26e] py-2.5 text-sm font-semibold text-[#3a1220]";

// eslint-disable-next-line @next/next/no-img-element -- private, authenticated file
const Picture = ({ pick, className }: { pick: Pick; className: string }) => <img src={`/api/a-dois/${pick.id}`} alt={pick.name} className={className} />;

export function Tonight({ invite, partner }: { invite: Invite; partner: string }) {
  const [pending, act] = useAct();
  const go = (what: string, value = "") => () => act(() => coupleAction(what, value));
  const title = (text: string) => <p className="font-serif text-xl">{text}</p>;

  return (
    <div className={HERO}>
      {!invite && (
        <>
          <button type="button" disabled={pending} onClick={go("ask")} aria-label="Hoje apetece-me"
            className="mx-auto mb-3 grid size-28 place-items-center rounded-full border-2 border-[#d8b26e] text-5xl">♡</button>
          {title("Hoje apetece-me")}
          <p className="text-sm opacity-80">{partner} recebe um aviso.</p>
        </>
      )}
      {invite && !invite.answer && invite.mine && (
        <>
          {title(`À espera de ${partner}`)}
          <button type="button" className={`${light} mt-4`} disabled={pending} onClick={go("withdraw")}>Retirar o pedido</button>
        </>
      )}
      {invite && !invite.answer && !invite.mine && (
        <>
          {title(`${partner}: hoje apetece-me ♥`)}
          <div className="mt-4 grid gap-2">
            <button type="button" className={gold} disabled={pending} onClick={go("reply", "aceito")}>Aceito</button>
            <button type="button" className={light} disabled={pending} onClick={go("reply", "mimos")}>Hoje só mimos</button>
            <button type="button" className={light} disabled={pending} onClick={go("reply", "amanha")}>Hoje não, amanhã sim?</button>
          </div>
        </>
      )}
      {invite?.answer === "mimos" && title("Hoje só mimos 🤍")}
      {invite?.answer === "amanha" && title("Hoje não, amanhã sim?")}
      {invite?.answer === "aceito" && (
        <>
          <p className="text-[11px] uppercase tracking-[0.15em] opacity-75">O sorteio de hoje</p>
          <p className="mt-1 font-serif text-3xl">{invite.place?.name ?? "Onde quiserem"}</p>
          <div className="mx-auto my-3 h-px w-16 bg-[#d8b26e]" />
          {title(invite.position?.name ?? "Como quiserem")}
          {invite.position?.note && <p className="mt-1 text-sm opacity-85">{invite.position.note}</p>}
          {invite.position?.image && <Picture pick={invite.position} className="mx-auto mt-3 max-h-64 rounded-2xl bg-white object-contain" />}
          <button type="button" className={`${light} mt-4`} disabled={pending} onClick={go("redraw")}>Sortear outra vez</button>
        </>
      )}
    </div>
  );
}

function useForm(done?: () => void) {
  const [pending, act] = useAct();
  return [pending, (form: FormData) => act(() => coupleForm(form), done)] as const;
}

function AddPick({ kind, label }: { kind: "local" | "posicao"; label: string }) {
  const [round, setRound] = useState(0);
  const [pending, send] = useForm(() => setRound((n) => n + 1));
  return (
    <form key={round} className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); send(new FormData(e.currentTarget)); }}>
      <input type="hidden" name="what" value="pick" />
      <input type="hidden" name="kind" value={kind} />
      <input name="name" className="input" aria-label={label} placeholder={label} maxLength={60} required />
      {kind === "posicao" && <input name="note" className="input" aria-label="Explicação" placeholder="Explicação (opcional)" maxLength={300} />}
      <button className="btn justify-center" disabled={pending}>Juntar</button>
    </form>
  );
}

export function Lists({ picks }: { picks: Pick[] }) {
  const [pending, act] = useAct();
  const [sending, send] = useForm();
  const go = (what: string, id: string) => () => act(() => coupleAction(what, id));
  return (
    <>
      {([["local", "Locais da casa", "Novo local"], ["posicao", "Posições", "Nova posição"]] as const).map(([kind, title, add]) => (
        <details key={kind} className="card">
          <summary className="cursor-pointer font-semibold">{title}</summary>
          <ul className="mt-1 divide-y divide-line">
            {picks.filter((p) => p.kind === kind).map((p) => (
              <li key={p.id} className="py-3">
                <p className={`font-serif ${p.off ? "text-muted line-through" : ""}`}>{p.name}</p>
                {p.note && <p className="text-xs text-muted">{p.note}</p>}
                {p.image && <Picture pick={p} className="mt-2 max-h-40 rounded-xl bg-white object-contain" />}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {p.off && !p.offByMe ? <span className="chip">fora do sorteio</span>
                    : <button type="button" className="btn btn-sm" disabled={pending} onClick={go("togglePick", p.id)}>{p.offByMe ? "Repor no sorteio" : "Tirar do sorteio"}</button>}
                  {kind === "posicao" && (p.image
                    ? <button type="button" className="btn btn-sm" disabled={pending} onClick={go("removeImage", p.id)}>Remover imagem</button>
                    : <label className="btn btn-sm cursor-pointer">{sending ? "A enviar…" : "Juntar imagem"}
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={sending}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const form = new FormData();
                            form.set("what", "image"); form.set("pickId", p.id); form.set("file", file);
                            send(form);
                          }} />
                      </label>)}
                  {p.own && <button type="button" className="text-xs text-muted underline" disabled={pending} onClick={go("removePick", p.id)}>Apagar</button>}
                </div>
              </li>
            ))}
          </ul>
          <AddPick kind={kind} label={add} />
        </details>
      ))}
    </>
  );
}

type Wish = { id: string; text: string; own: boolean; answer: string | null; match: "quero" | "talvez" | null };

export function Wishes({ wishes }: { wishes: Wish[] }) {
  const [pending, act] = useAct();
  const groups = [
    ["Querem os dois", wishes.filter((w) => w.match === "quero")],
    ["A experimentar, sem pressa", wishes.filter((w) => w.match === "talvez")],
  ] as const;
  return (
    <>
      {groups.map(([title, list]) => list.length > 0 && (
        <div key={title} className="card !border-[#c9a15f]">
          <p className="text-xs uppercase tracking-wider text-muted">{title}</p>
          <ul>{list.map((w) => <li key={w.id} className="pt-2 font-serif">♡ {w.text}</li>)}</ul>
        </div>
      ))}
      <ul className="space-y-2">
        {wishes.map((w) => (
          <li key={w.id} className="card">
            <p className="font-serif">{w.text}</p>
            <div className="mt-2 flex gap-2">
              {(["quero", "talvez", "não"] as const).map((a) => (
                <button key={a} type="button" disabled={pending} aria-pressed={w.answer === a} onClick={() => act(() => coupleAction("answer", `${w.id}:${a}`))}
                  className={`flex-1 rounded-full border py-1.5 text-sm first-letter:uppercase ${w.answer === a ? "border-[#b0465a] bg-[#b0465a] text-white" : "border-line"}`}>{a}</button>
              ))}
            </div>
            {w.own && <button type="button" className="mt-2 text-xs text-muted underline" disabled={pending} onClick={() => act(() => coupleAction("removeWish", w.id))}>Retirar a minha ideia</button>}
          </li>
        ))}
      </ul>
    </>
  );
}

export function TextForm({ kind, label, button, placeholder, max }: { kind: "message" | "wish"; label: string; button: string; placeholder: string; max: number }) {
  const [text, setText] = useState("");
  const [pending, act] = useAct();
  return (
    <form className="card grid gap-2" onSubmit={(e) => { e.preventDefault(); act(() => coupleAction(kind, text), () => setText("")); }}>
      <label className="label" htmlFor={kind}>{label}</label>
      <textarea id={kind} className="input" rows={2} required maxLength={max} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn btn-primary justify-center" disabled={pending}>{button}</button>
    </form>
  );
}

export function NightForm() {
  const [note, setNote] = useState("");
  const [round, setRound] = useState(0);
  const [pending, act] = useAct();
  return (
    <details className="card">
      <summary className="cursor-pointer font-semibold">Marcar um serão</summary>
      <form key={round} className="mt-3 grid gap-3" onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        act(() => coupleForm(form), () => { setNote(""); setRound((n) => n + 1); });
      }}>
        <label className="block"><span className="label">Dia</span><input type="date" name="date" className="input" required /></label>
        <label className="block"><span className="label">Hora (opcional)</span><input type="time" name="time" className="input" /></label>
        <div className="flex flex-wrap gap-2">
          {["Telemóveis de lado", "Jantar a dois", "Massagem", "Música", "Sem pressas"].map((s) => (
            <button key={s} type="button" className="rounded-full border border-line px-3 py-1.5 text-sm" onClick={() => setNote((n) => (n ? `${n}, ${s.toLowerCase()}` : s))}>{s}</button>
          ))}
        </div>
        <label className="block"><span className="label">Plano (opcional)</span><input name="note" className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <button className="btn btn-primary justify-center" disabled={pending}>Marcar</button>
      </form>
    </details>
  );
}
