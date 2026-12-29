/** The tabs of the app, and how each account arranges them. Shared by the server and the browser. */
export const TABS = [
  ["/dashboard", "Dashboard"], ["/agenda", "Agenda"], ["/saude", "Saúde"], ["/consultas", "Consultas e Exames"], ["/medicoes", "Medições"],
  ["/ciclo", "Ciclo & Saúde Feminina"], ["/medicacao", "Medicação"], ["/vacinacao", "Vacinação"], ["/cofre", "Cofre de Saúde"],
  ["/documentos", "Documentos"], ["/bem-estar", "Bem-estar"], ["/tarefas", "Gestão Pessoal"], ["/despesas", "Despesas"], ["/a-dois", "A dois"],
  ["/definicoes", "Definições"],
] as const;

export type Tab = (typeof TABS)[number][0];
export type NavPrefs = { navOrder?: string[]; hiddenNav?: string[]; shortcuts?: string[] };

/** Without these two there would be no way back. */
export const ALWAYS: readonly string[] = ["/dashboard", "/definicoes"];
const DEFAULT_SHORTCUTS: Tab[] = ["/saude", "/agenda"];

/** Every tab this account can have, in its order, saying which are hidden. */
export function arrange(prefs: NavPrefs, male: boolean) {
  const all = TABS.filter(([href]) => !(male && href === "/ciclo"));
  const order = (prefs.navOrder ?? []).filter((h) => all.some(([href]) => href === h));
  // A tab added later appears next to its neighbour in the default order, not at the bottom.
  all.forEach(([href], i) => { if (!order.includes(href)) order.splice(Math.min(i, order.length), 0, href); });
  return order.map((h) => {
    const [href, label] = all.find(([x]) => x === h)!;
    return { href, label, hidden: !ALWAYS.includes(href) && (prefs.hiddenNav ?? []).includes(href) };
  });
}

/** The two tabs beside the "+" on a phone: the chosen ones while visible, otherwise the next that is. */
export function shortcuts(prefs: NavPrefs, male: boolean) {
  const visible = arrange(prefs, male).filter((t) => !t.hidden && t.href !== "/dashboard");
  const wanted = [...(prefs.shortcuts ?? []), ...DEFAULT_SHORTCUTS, ...visible.map((t) => t.href)];
  return [...new Set(wanted)].flatMap((h) => visible.find((t) => t.href === h) ?? []).slice(0, 2);
}
