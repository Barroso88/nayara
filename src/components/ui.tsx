import Link from "next/link";
import { Plus, Flower2 } from "lucide-react";
import { Mountain } from "./art";

export function PageHeader({ title, intro, children }: { title: string; intro?: string; children?: React.ReactNode }) {
  return (
    <header className="rise mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="page-title">{title}</h1>
        {intro && <p className="mt-1 text-sm text-muted">{intro}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </header>
  );
}

export function Card({ title, href, linkLabel = "Ver tudo", className = "", children }: {
  title?: string; href?: string; linkLabel?: string; className?: string; children: React.ReactNode;
}) {
  return (
    <section className={`card rise ${className}`}>
      {title && (
        <div className="card-head mb-4 flex items-baseline justify-between gap-2">
          <h2 className="card-title">{title}</h2>
          {href && <Link href={href} className="text-xs font-medium text-sage-deep hover:underline">{linkLabel}</Link>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ text, href, label }: { text: string; href?: string; label?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <span className="rounded-full bg-rose-soft p-3"><Flower2 size={20} className="only-f text-muted" /><Mountain className="only-m h-5 w-7 text-muted" /></span>
      <p className="max-w-xs text-sm text-muted">{text}</p>
      {href && <NewButton href={href} label={label ?? "Adicionar"} />}
    </div>
  );
}

export const NewButton = ({ href, label }: { href: string; label: string }) => (
  <Link href={href} className="btn btn-primary"><Plus size={16} />{label}</Link>
);

export function Row({ href, title, detail, aside, lead }: { href: string; title: React.ReactNode; detail?: React.ReactNode; aside?: React.ReactNode; lead?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-b border-line py-2.5 last:border-0 last:pb-0">
      {lead}
      <Link href={href} className="min-w-0 flex-1 rounded-lg py-1 hover:text-sage-deep">
        <span className="block truncate text-base font-medium leading-snug">{title}</span>
        {detail && <span className="block truncate text-xs text-muted">{detail}</span>}
      </Link>
      {aside}
    </li>
  );
}

export const Fact = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div>
    <dt className="label !mb-0">{label}</dt>
    <dd className="whitespace-pre-wrap text-sm">{value || "—"}</dd>
  </div>
);

const SECTIONS = {
  saude: [["/saude", "Visão Geral"], ["/medicoes", "Medições"], ["/saude?sep=historico", "Histórico"], ["/saude?sep=perfil", "Perfil"]],
  cuidados: [["/consultas", "Consultas"], ["/exames", "Exames"], ["/exames?status=resultado+disponível", "Resultados"]],
  pessoal: [["/tarefas", "Tarefas"], ["/listas", "Listas"], ["/datas", "Datas importantes"], ["/notas", "Notas"]],
} as const;
export type Section = keyof typeof SECTIONS;

export function Tabs({ section, active }: { section: Section; active: string }) {
  return (
    <nav aria-label="Secções" className="tabs">
      {SECTIONS[section].map(([href, label]) => <Link key={href} href={href} aria-current={href === active ? "page" : undefined}>{label}</Link>)}
    </nav>
  );
}
