import { coupleAction } from "@/app/actions";
import { ActionButton } from "@/components/client";
import { Lists, NightForm, Tonight, TextForm, Wishes } from "@/components/couple-ui";
import * as couple from "@/lib/couple";
import { fmtLongDay } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata = { title: "A dois" };

const hero = "rounded-[1.5rem] border border-[#c9a15f] bg-gradient-to-br from-[#5c1a30] via-[#8e2f45] to-[#b35a4a] p-5 text-white";

export default async function Couple() {
  const { db, user } = await requireUser();
  const found = await couple.status(db, user.id);
  const heading = <h1 className="font-serif text-3xl font-semibold">A dois</h1>;

  if (found.state !== "open") {
    return (
      <div className="adois mx-auto max-w-md space-y-4">
        {heading}
        <div className={`${hero} text-center`}>
          <p className="font-serif text-xl">Um espaço só para os dois</p>
          <p className="mt-1 text-sm opacity-85">Só abre quando a outra pessoa aceitar. Qualquer um o pode fechar, e o que lá estiver é apagado.</p>
        </div>
        {found.state === "received" && (
          <div className="card space-y-3 text-center">
            <p><strong>{found.partner!.name}</strong> convidou-te.</p>
            <ActionButton className="btn btn-primary w-full justify-center" action={coupleAction.bind(null, "accept", "")}>Aceitar</ActionButton>
            <ActionButton className="btn w-full justify-center" action={coupleAction.bind(null, "leave", "")}>Agora não</ActionButton>
          </div>
        )}
        {found.state === "sent" && (
          <div className="card space-y-3 text-center">
            <p>À espera que <strong>{found.partner!.name}</strong> aceite, em Mais → A dois.</p>
            <ActionButton className="btn w-full justify-center" action={coupleAction.bind(null, "leave", "")}>Cancelar convite</ActionButton>
          </div>
        )}
        {found.state === "none" && (
          <div className="card space-y-2">
            {found.others.length ? found.others.map((o) => (
              <ActionButton key={o.id} className="btn btn-primary w-full justify-center" confirm={`Convidar ${o.name} para o espaço a dois?`} confirmLabel="Convidar" confirmClass="btn-primary" action={coupleAction.bind(null, "invite", o.id)}>Convidar {o.name.split(" ")[0]}</ActionButton>
            )) : <p className="text-sm text-muted">A outra pessoa precisa de ter conta nesta aplicação.</p>}
          </div>
        )}
      </div>
    );
  }

  const data = await couple.view(db, user.id);
  const [next, ...later] = data.nights;
  const card = (title: string) => <h2 className="pt-2 font-serif text-xl font-semibold">{title}</h2>;
  return (
    <div className="adois mx-auto max-w-md space-y-3">
      {heading}
      <Tonight invite={data.invite} partner={data.partner.name} />

      {card(`De ${data.partner.name}`)}
      {data.received.length ? data.received.map((m, i) => (
        <div key={m.id} className={i ? "card" : hero}>
          <p className="text-xs opacity-75">{m.at.toLocaleDateString("pt-PT", { day: "numeric", month: "long" })}{m.fresh && " · novo"}</p>
          <p className={i ? "mt-1" : "mt-1 font-serif text-lg leading-relaxed"}>{m.text}</p>
        </div>
      )) : <p className="card text-sm text-muted">Ainda não há recados.</p>}
      <TextForm kind="message" label="O teu recado" button="Deixar recado" placeholder="Escreve algo para quando abrir a app…" max={500} />
      {data.sent && <p className="text-xs text-muted">O teu último: “{data.sent.text}”</p>}

      {card("Noites a dois")}
      {next && (
        <div className={`${hero} text-center`}>
          <p className="font-serif text-2xl first-letter:uppercase">{fmtLongDay(next.date)}</p>
          <p className="text-sm opacity-85">{[next.time, next.note].filter(Boolean).join(" · ")}</p>
          <ActionButton className="btn btn-sm mt-3 !text-ink" confirm="Desmarcar este serão?" confirmLabel="Desmarcar" action={coupleAction.bind(null, "removeNight", next.id)}>Desmarcar</ActionButton>
        </div>
      )}
      {later.map((n) => (
        <div key={n.id} className="card flex items-center justify-between gap-2 text-sm">
          <span><span className="block font-semibold first-letter:uppercase">{fmtLongDay(n.date)}</span><span className="text-muted">{[n.time, n.note].filter(Boolean).join(" · ")}</span></span>
          <ActionButton className="btn btn-sm" confirm="Desmarcar este serão?" confirmLabel="Desmarcar" action={coupleAction.bind(null, "removeNight", n.id)}>Desmarcar</ActionButton>
        </div>
      ))}
      <NightForm />

      {card("Desejos em segredo")}
      <Wishes wishes={data.wishes} />
      <TextForm kind="wish" label="Juntar uma ideia minha" button="Juntar" placeholder="O que te apetece?" max={120} />

      {card("As nossas listas")}
      <Lists picks={data.picks} />

      <div className="pt-4 text-center">
        <ActionButton className="btn btn-sm btn-danger" confirm="Fechar o espaço a dois? Tudo o que lá está é apagado para os dois e não é possível anular." confirmLabel="Fechar o espaço" action={coupleAction.bind(null, "leave", "")}>Fechar o espaço</ActionButton>
      </div>
    </div>
  );
}
