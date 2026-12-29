"use client";

import { saveAction } from "@/app/actions";
import { RESOURCES } from "@/lib/resources";
import { ActionForm } from "./client";

export function RecordForm({ resource, id = null, link = null, values, submit, links, people = [], family = [], about = [] }: {
  resource: string; id?: string | null; link?: { type: string; id: string } | null; values: Record<string, string>; submit?: string;
  links?: { value: string; group: string; title: string; date: string | null }[];
  /** Accounts that can receive a copy of a new record. */
  people?: { id: string; name: string }[];
  /** Household members, and the ids of those the record is about. */
  family?: { id: string; name: string; role: string }[]; about?: string[];
}) {
  const r = RESOURCES[resource]!;
  const current = link ? `${link.type}:${link.id}` : values.associado ?? "";
  // A file attached to a task or a note must not lose that link just by being edited.
  const choices = links && current && !links.some((l) => l.value === current)
    ? [...links, { value: current, group: "Outro registo", title: "Manter a associação atual", date: null }]
    : links;
  const field = (f: (typeof r.fields)[number]) => {
    const uid = `f-${resource}-${f.name}`;
    const required = f.required || (f.type === "file" && !id);
    const common = { id: uid, name: f.name, required, className: "input", defaultValue: values[f.name] ?? (id ? "" : f.initial ?? "") };
    if (f.type === "checkbox")
      return (
        <label key={f.name} className="flex items-center gap-2 self-end pb-3 text-sm">
          <input type="checkbox" name={f.name} defaultChecked={id ? values[f.name] === "on" : (values[f.name] ?? f.initial) === "on"} className="size-4 accent-[var(--sage-deep)]" />
          {f.label}
        </label>
      );
    return (
      <div key={f.name} className={f.wide ? "sm:col-span-2" : ""}>
        <label className="label" htmlFor={uid}>{f.label}{required && " *"}</label>
        {f.type === "textarea" ? <textarea {...common} rows={3} />
          : f.type === "select" ? (
            <select {...common}>
              {!f.initial && <option value="">Escolher…</option>}
              {f.options!.map((o) => typeof o === "string" ? <option key={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : f.type === "file" ? <input id={uid} name={f.name} type="file" required={required} accept="application/pdf,image/png,image/jpeg,image/webp" className="input" />
            : (
              <>
                <input {...common}
                  // The title is filled from the file name when left empty.
                  required={required && !(resource === "documentos" && f.name === "title")}
                  type={f.type === "datetime" ? "datetime-local" : f.type === "times" ? "text" : f.type}
                  step={f.type === "number" ? "any" : undefined} min={f.min} max={f.max}
                  list={f.suggestions ? `${uid}-list` : undefined} />
                {f.suggestions && <datalist id={`${uid}-list`}>{f.suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
              </>
            )}
        {f.hint && <p className="mt-1 text-xs text-muted">{f.hint}</p>}
      </div>
    );
  };
  const folded = r.fields.filter((f) => f.more);
  return (
    <ActionForm action={saveAction.bind(null, resource, id, link)} submit={submit} className="card grid gap-4 sm:grid-cols-2">
      {r.fields.map((f) => !f.more ? field(f) : f === folded[0] && (
        // Closed fields are still sent; it starts open when there is something in them.
        <details key="mais" className="group rounded-2xl border-2 border-sage-deep bg-sage-soft sm:col-span-2" open={folded.some((x) => values[x.name])}>
          <summary className="flex cursor-pointer list-none items-center gap-3 p-3 [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-sage-deep text-xl text-white transition-transform group-open:rotate-45">+</span>
            <span><span className="block font-semibold">Mais detalhes</span><span className="block text-xs text-muted">{folded.map((x) => x.label).join(", ")}</span></span>
          </summary>
          <div className="grid gap-4 px-3 pb-3 sm:grid-cols-2">{folded.map(field)}</div>
        </details>
      ))}
      {family.length > 0 && (
        <fieldset className="sm:col-span-2">
          <legend className="label">Para quem</legend>
          <input type="hidden" name="comPessoas" value="1" />
          <div className="flex flex-wrap gap-2">
            {family.map((m) => (
              <label key={m.id} className="btn btn-sm has-checked:!border-sage-deep has-checked:!bg-sage-soft">
                <input type="checkbox" name="paraQuem" value={m.id} defaultChecked={about.includes(m.id)} className="size-4 accent-[var(--sage-deep)]" />
                {m.name.split(" ")[0]}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted">Sem escolher ninguém, é geral. O que for para quem não tem conta aparece nas contas de todos; o que for para um adulto aparece também na dele.</p>
        </fieldset>
      )}
      {people.length > 0 && (
        <fieldset className="sm:col-span-2">
          <legend className="label">{id ? "Partilhar com" : "Aparece também na conta de"}</legend>
          {people.map((p) => (
            <label key={p.id} className="mr-4 inline-flex items-center gap-2 py-1 text-sm">
              <input type="checkbox" name="tambem" value={p.id} className="size-4 accent-[var(--sage-deep)]" />
              {p.name}
            </label>
          ))}
          <p className="mt-1 text-xs text-muted">Ficam ligadas: alterar, concluir ou apagar numa conta muda também na outra.</p>
        </fieldset>
      )}
      {choices && (
        <div className="sm:col-span-2">
          <label className="label" htmlFor="f-associado">Associado a</label>
          <select id="f-associado" name="associado" className="input" defaultValue={current}>
            <option value="">Sem associação</option>
            {[...new Set(choices.map((l) => l.group))].map((g) => (
              <optgroup key={g} label={g}>
                {choices.filter((l) => l.group === g).map((l) => <option key={l.value} value={l.value}>{l.title}{l.date ? ` (${l.date.split("-").reverse().join("/")})` : ""}</option>)}
              </optgroup>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted">A consulta, exame, vacina ou tratamento a que este documento pertence.</p>
        </div>
      )}
    </ActionForm>
  );
}
