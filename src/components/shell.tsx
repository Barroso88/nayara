"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Bell, HeartHandshake, CalendarDays, ClipboardPlus, FileText, ShieldCheck, Flower2, Heart, HeartPulse, Home, LayoutDashboard, LogOut, MoreHorizontal, Pill, Plus, Settings, Syringe, UserRound, Users, Wallet, X } from "lucide-react";
import { logoutAction } from "@/app/actions";
import { Lotus, Mountain } from "./art";
import { GlobalSearch } from "./client";
import { firstName } from "@/lib/format";

/** href, label, icon, other routes that belong to the same entry */
const NAV = [
  ["/dashboard", "Dashboard", LayoutDashboard, []],
  ["/agenda", "Agenda", CalendarDays, ["/eventos"]],
  ["/saude", "Saúde", Heart, ["/condicoes", "/alergias"]],
  ["/consultas", "Consultas e Exames", ClipboardPlus, ["/exames"]],
  ["/medicoes", "Medições", Activity, ["/medidas"]],
  ["/ciclo", "Ciclo & Saúde Feminina", Flower2, ["/feminina", "/gravidez"]],
  ["/medicacao", "Medicação", Pill, []],
  ["/vacinacao", "Vacinação", Syringe, []],
  ["/cofre", "Cofre de Saúde", ShieldCheck, []],
  ["/documentos", "Documentos", FileText, []],
  ["/bem-estar", "Bem-estar", HeartPulse, ["/diario", "/habitos"]],
  ["/tarefas", "Gestão Pessoal", Users, ["/listas", "/datas", "/notas"]],
  ["/despesas", "Despesas", Wallet, []],
  ["/a-dois", "A dois", HeartHandshake, []],
  ["/definicoes", "Definições", Settings, []],
] as const;

const ADD = [
  ["/eventos/novo", "Evento"], ["/consultas/novo", "Consulta"], ["/medidas/novo", "Medição"],
  ["/medicacao/novo", "Medicamento"], ["/tarefas/novo", "Tarefa"], ["/documentos/novo", "Documento"], ["/despesas/nova", "Despesa"],
] as const;

function Brand({ name, male, className = "" }: { name: string; male: boolean; className?: string }) {
  const Symbol = male ? Mountain : Lotus;
  return (
    <Link href="/dashboard" className={`flex min-w-0 items-center text-gold-deep ${className}`}>
      <Symbol className="h-7 w-11" />
      <span className="brand max-w-full truncate font-serif text-2xl uppercase tracking-[0.12em]">{firstName(name)}</span>
    </Link>
  );
}

export function Shell({ name, reminders, photo, male, children }: { name: string; reminders: number; photo: string | null; male: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const [sheet, setSheet] = useState<"menu" | "novo" | null>(null);
  const under = (href: string) => path === href || path.startsWith(`${href}/`);
  const close = () => setSheet(null);

  const nav = (
    <>
      <Brand male={male} name={name} className="mb-5 flex-col" />
      <nav aria-label="Principal" className="flex-1 space-y-1 overflow-y-auto">
        {NAV.filter(([href]) => !(male && href === "/ciclo")).map(([href, label, Icon, also]) => {
          const active = under(href) || also.some(under);
          return (
            <Link key={href} href={href} onClick={close} aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${active ? "bg-sage-deep text-white" : "hover:bg-card"}`}>
              <Icon size={18} strokeWidth={1.7} />{label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-3 rounded-2xl bg-card p-3 text-sm">
        <p className="flex items-center gap-1.5 font-semibold">Cuida de ti <Heart size={14} className="only-f text-rose-deep" /><Mountain className="only-m h-4 w-6 text-sage-deep" /></p>
        <p className="text-muted">Todos os dias</p>
      </div>
      <form action={logoutAction} className="mt-2"><button className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-card"><LogOut size={15} /> Terminar sessão</button></form>
    </>
  );

  const bell = (
    <Link href="/notificacoes" className="relative grid size-10 place-items-center" aria-label={reminders ? `Notificações: ${reminders}` : "Notificações"}>
      <Bell size={21} strokeWidth={1.7} />
      {reminders > 0 && <span className="absolute right-0 top-0 grid min-w-[1.15rem] place-items-center rounded-full bg-rose-deep px-1 text-[10px] font-bold text-card">{reminders}</span>}
    </Link>
  );

  return (
    <div className="lg:pl-60">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-side p-4 lg:flex">{nav}</aside>
      {sheet === "menu" && (
        <aside className="fixed inset-0 z-40 flex flex-col bg-side p-4 lg:hidden">
          <button className="btn btn-sm absolute right-4 top-4" onClick={close} aria-label="Fechar menu"><X size={16} /></button>
          {nav}
        </aside>
      )}

      <header className="mx-auto flex max-w-6xl items-center gap-2 px-4 pt-3 sm:px-8 lg:pt-6">
        <div className="hidden w-full max-w-md lg:block"><GlobalSearch /></div>
        <div className="lg:hidden"><GlobalSearch compact /></div>
        <Brand male={male} name={name} className="mx-auto gap-2 lg:hidden" />
        <div className="flex items-center gap-3 lg:ml-auto">
          {bell}
          <Link href="/definicoes" aria-label={`Perfil de ${name}`} className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-rose-soft text-rose-deep lg:size-11">
            {/* eslint-disable-next-line @next/next/no-img-element -- private, authenticated file */}
            {photo ? <img src={photo} alt="" className="size-full object-cover" /> : <UserRound size={20} />}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-4 sm:px-8 lg:pb-12">{children}</main>

      {sheet === "novo" && (
        <div className="fixed inset-0 z-30 bg-ink/20 lg:hidden" onClick={close}>
          <div className="card absolute inset-x-4 bottom-24 grid grid-cols-2 gap-2">
            {ADD.map(([href, label]) => <Link key={href} href={href} onClick={close} className="btn"><Plus size={14} />{label}</Link>)}
          </div>
        </div>
      )}
      <nav aria-label="Atalhos" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-end border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        {([["/dashboard", "Início", Home], ["/saude", "Saúde", Heart]] as const).map(([href, label, Icon]) => (
          <Link key={href} href={href} className={`flex flex-col items-center gap-1 py-2 text-[11px] ${under(href) ? "text-sage-deep" : "text-muted"}`}><Icon size={20} />{label}</Link>
        ))}
        <button className="mx-auto -mt-4 mb-2 grid size-14 place-items-center rounded-full bg-sage-deep text-white shadow-lg" aria-label="Adicionar" aria-expanded={sheet === "novo"} onClick={() => setSheet(sheet === "novo" ? null : "novo")}><Plus size={26} /></button>
        <Link href="/agenda" className={`flex flex-col items-center gap-1 py-2 text-[11px] ${under("/agenda") ? "text-sage-deep" : "text-muted"}`}><CalendarDays size={20} />Agenda</Link>
        <button className="flex flex-col items-center gap-1 py-2 text-[11px] text-muted" onClick={() => setSheet("menu")}><MoreHorizontal size={20} />Mais</button>
      </nav>
    </div>
  );
}
