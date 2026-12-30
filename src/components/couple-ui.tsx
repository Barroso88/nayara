"use client";

import { useState, useTransition } from "react";
import { coupleAction, coupleForm } from "@/app/actions";
import { Accepted, HeartRing } from "./adois/hearts";
import { ActionButton, toast } from "./client";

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
type Invite = { mine: boolean; box: boolean; answer: "aceito" | "mimos" | "amanha" | null; place: Pick | null; position: Pick | null } | null;

const HERO = "overflow-hidden rounded-[1.5rem] border border-[#c9a15f] bg-[#0d0508] py-6 text-center text-[#fbeee6]";
const light = "w-full rounded-2xl border border-[#d8b26e] py-2.5 text-sm font-semibold transition-transform active:scale-[0.97]";
const gold = "w-full rounded-2xl bg-[#e8b464] py-2.5 text-sm font-semibold text-[#2a0c14] transition-transform active:scale-[0.97]";

// eslint-disable-next-line @next/next/no-img-element -- private, authenticated file
const Picture = ({ pick, className }: { pick: Pick; className: string }) => <img src={`/api/a-dois/${pick.id}`} alt={pick.name} className={className} />;

const Proposal = ({ pick }: { pick: Pick }) => (
  <div className="mt-3">
    <p className="font-serif text-lg">{pick.name}</p>
    {pick.note && <p className="text-sm opacity-85">{pick.note}</p>}
    {pick.image && <Picture pick={pick} className="mx-auto mt-2 max-h-64 rounded-2xl bg-white object-contain" />}
  </div>
);

export function Tonight({ invite, partner }: { invite: Invite; partner: string }) {
  const [pending, act] = useAct();
  const go = (what: string, value = "") => () => act(() => coupleAction(what, value));
  const title = (text: string) => <p className="px-5 font-serif text-2xl italic text-[#f3d49a]">{text}</p>;

  return (
    <div className={HERO}>
      {!invite && (
        <>
          {title("Hoje apetece-me...")}
          <HeartRing label="Hoje apetece-me" disabled={pending} onTap={go("ask")} />
          <p className="px-5 text-sm text-[#e0bab3]">Toca no coração · {partner} recebe um aviso</p>
        </>
      )}
      {invite && !invite.answer && invite.mine && (
        <div className="px-5">
          {title(`À espera de ${partner}...`)}
          {invite.box && invite.position ? <Proposal pick={invite.position} /> : <HeartRing />}
          <button type="button" className={`${light} mt-4`} disabled={pending} onClick={go("withdraw")}>Retirar o pedido</button>
        </div>
      )}
      {invite && !invite.answer && !invite.mine && (
        <div className="px-5">
          {title(`${partner}: hoje apetece-me ♥`)}
          {invite.box && invite.position ? <Proposal pick={invite.position} /> : <HeartRing />}
          <div className="mt-4 grid gap-2">
            <button type="button" className={gold} disabled={pending} onClick={go("reply", "aceito")}>Aceito</button>
            <button type="button" className={light} disabled={pending} onClick={go("reply", "mimos")}>Hoje só mimos</button>
            <button type="button" className={light} disabled={pending} onClick={go("reply", "amanha")}>Hoje não, amanhã sim?</button>
          </div>
        </div>
      )}
      {invite?.answer === "mimos" && title("Hoje só mimos 🤍")}
      {invite?.answer === "amanha" && title("Hoje não, amanhã sim?")}
      {invite?.answer === "aceito" && <Drawn invite={invite} partner={partner} pending={pending} redraw={go("redraw")} />}
    </div>
  );
}

/** Accepted: the animation, and under it what was drawn. */
function Drawn({ invite, partner, pending, redraw }: { invite: NonNullable<Invite>; partner: string; pending: boolean; redraw: () => void }) {
  const [lit, setLit] = useState(false);
  const [shown, setShown] = useState(false);
  const waiting = invite.mine ? `À espera de ${partner}...` : "Aceitaste...";
  const done = invite.mine ? `${partner} aceitou ♥` : "Aceitaste ♥";
  return (
    <>
      <p aria-live="polite" className="px-5 font-serif text-2xl italic text-[#f3d49a]">{lit ? done : waiting}</p>
      <Accepted box={invite.box} seenKey={`${new Date().toDateString()}:${invite.box}:${invite.mine}`} onLit={() => setLit(true)} onReveal={() => setShown(true)} />
      <div className={`px-5 transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.23,1,0.32,1)] ${shown ? "" : "pointer-events-none translate-y-3 opacity-0 motion-reduce:translate-y-0"}`}>
        {!invite.box && <p className="mb-1 font-serif text-3xl italic text-[#f3d49a]">{invite.place?.name ?? "Onde quiserem"}</p>}
        <p className={invite.box ? "font-serif text-2xl italic text-[#f3d49a]" : "font-serif text-xl"}>{invite.position?.name ?? "Como quiserem"}</p>
        {invite.position?.note && <p className="mt-1 text-sm opacity-85">{invite.position.note}</p>}
        {invite.position?.image && <Picture pick={invite.position} className="mx-auto mt-3 max-h-64 rounded-2xl bg-white object-contain" />}
        <button type="button" className={`${light} mt-4`} disabled={pending} onClick={redraw}>Sortear outra vez</button>
      </div>
    </>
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

function EditPick({ pick, done }: { pick: Pick; done: () => void }) {
  const [pending, send] = useForm(done);
  return (
    <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); send(new FormData(e.currentTarget)); }}>
      <input type="hidden" name="what" value="editPick" />
      <input type="hidden" name="pickId" value={pick.id} />
      <input name="name" className="input" aria-label="Nome" defaultValue={pick.name} maxLength={60} required autoFocus />
      {pick.kind === "posicao" && <input name="note" className="input" aria-label="Explicação" placeholder="Explicação (opcional)" defaultValue={pick.note} maxLength={300} />}
      <div className="flex gap-2">
        <button className="btn btn-sm btn-primary" disabled={pending}>Guardar</button>
        <button type="button" className="btn btn-sm" onClick={done}>Cancelar</button>
      </div>
    </form>
  );
}

export function Lists({ picks }: { picks: Pick[] }) {
  const [pending, act] = useAct();
  const [sending, send] = useForm();
  const [editing, setEditing] = useState("");
  const go = (what: string, id: string) => () => act(() => coupleAction(what, id));
  return (
    <>
      {([["local", "Locais da casa", "Novo local"], ["posicao", "Posições", "Nova posição"]] as const).map(([kind, title, add]) => (
        <details key={kind} className="card">
          <summary className="cursor-pointer font-semibold">{title}</summary>
          <ul className="mt-1 divide-y divide-line">
            {picks.filter((p) => p.kind === kind).map((p) => (
              <li key={p.id} className="py-3">
                {editing === p.id ? <EditPick pick={p} done={() => setEditing("")} /> : (
                  <>
                    <p className={`font-serif ${p.off ? "text-muted line-through" : ""}`}>{p.name}</p>
                    {p.note && <p className="text-xs text-muted">{p.note}</p>}
                  </>
                )}
                {p.image && <Picture pick={p} className="mt-2 max-h-40 rounded-xl bg-white object-contain" />}
                <div className={editing === p.id ? "hidden" : "mt-2 flex flex-wrap items-center gap-2"}>
                  {p.off && !p.offByMe ? <span className="chip">fora do sorteio</span>
                    : <button type="button" className="btn btn-sm" disabled={pending} onClick={go("togglePick", p.id)}>{p.offByMe ? "Repor no sorteio" : "Tirar do sorteio"}</button>}
                  {kind === "posicao" && (p.image
                    ? <button type="button" className="btn btn-sm" disabled={pending} onClick={go("removeImage", p.id)}>Remover imagem</button>
                    : <label className="btn btn-sm cursor-pointer">{sending ? "A enviar…" : "Juntar imagem"}
                        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" disabled={sending}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const form = new FormData();
                            form.set("what", "image"); form.set("pickId", p.id); form.set("file", file);
                            send(form);
                          }} />
                      </label>)}
                  <button type="button" className="btn btn-sm" onClick={() => setEditing(p.id)}>Editar</button>
                  <ActionButton className="btn btn-sm btn-danger" confirm={`Apagar "${p.name}"${p.image ? " e a sua imagem" : ""}? Desaparece para os dois.`} action={coupleAction.bind(null, "removePick", p.id)}>Apagar</ActionButton>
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

export function TextForm({ kind, label, button, placeholder, max }: { kind: "message"; label: string; button: string; placeholder: string; max: number }) {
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
