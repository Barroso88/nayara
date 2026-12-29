/** Declarative definition of every record type. Safe to import on the client. */
import { MEASURES } from "./format";

export type FieldType = "text" | "textarea" | "date" | "time" | "datetime" | "number" | "select" | "checkbox" | "file" | "times";
export type Field = {
  name: string;
  label: string;
  type: FieldType;
  options?: readonly (string | { value: string; label: string })[];
  suggestions?: readonly string[];
  required?: boolean;
  more?: boolean; secret?: boolean; // encrypted at rest
  wide?: boolean;
  hint?: string;
  initial?: string;
  min?: number;
  max?: number;
  group?: string;
};

export type Resource = {
  key: string;
  plural: string;
  singular: string;
  female: boolean;
  intro: string;
  title: string;
  subtitle: string[];
  date?: string;
  filters: string[];
  attachments?: boolean;
  fields: Field[];
};

const f = (name: string, label: string, type: FieldType = "text", extra: Partial<Field> = {}): Field =>
  ({ name, label, type, wide: type === "textarea", ...extra });
const select = (name: string, label: string, options: Field["options"], extra: Partial<Field> = {}) =>
  f(name, label, "select", { options, ...extra });
const req = { required: true };
const secret = { secret: true };
const more = { more: true }; // rarely needed: folded under "Mais detalhes"

export const WOMEN_KINDS = ["Rastreio do colo do útero", "Citologia (Papanicolau)", "Ecografia ginecológica", "Contraceção", "Nota médica"] as const;
export const EVENT_CATEGORIES = ["Consulta médica", "Consulta dentária", "Consulta de especialidade", "Exame médico", "Análises clínicas", "Tratamento", "Pessoal", "Família", "Viagem", "Outro"] as const;
export const EVENT_STATUS = ["agendado", "concluído", "cancelado", "reagendado"] as const;
export const DOC_CATEGORIES = ["Análises clínicas", "Exames", "Receitas médicas", "Relatórios médicos", "Atestados", "Certificados de vacinação", "Seguros", "Documentos pessoais", "Faturas", "Outros"] as const;
export const RECURRENCE = ["nunca", "diária", "semanal", "mensal", "anual"] as const;
const SCALE = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} de 5` }));
export const MOODS = ["Muito em baixo", "Em baixo", "Normal", "Bem", "Muito bem"] as const;

const list: Resource[] = [
  {
    key: "eventos", plural: "Eventos", singular: "Evento", female: false, intro: "Compromissos pessoais, família, viagens e tratamentos.",
    title: "title", subtitle: ["category", "location"], date: "date", filters: ["category", "status"], attachments: true,
    fields: [
      f("title", "Título", "text", { ...req, wide: true }),
      select("category", "Categoria", EVENT_CATEGORIES, req),
      f("date", "Data", "date", req),
      f("startTime", "Início", "time"), f("endTime", "Fim", "time"),
      f("location", "Localização", "text", more), f("professional", "Profissional ou entidade", "text", more),
      f("address", "Morada", "text", more), f("contact", "Contacto", "text", more),
      select("status", "Estado", EVENT_STATUS, { initial: "agendado" }),
      select("recurrence", "Repetir", RECURRENCE, { initial: "nunca" }),
      f("recurrenceUntil", "Repetir até", "date"),
      f("reminderDays", "Lembrar (dias antes)", "number", { min: 0, max: 365, hint: "Vazio: usa a antecedência das Definições." }),
      f("notes", "Notas", "textarea", secret),
    ],
  },
  {
    key: "consultas", plural: "Consultas", singular: "Consulta", female: true, intro: "O percurso de cada consulta, antes e depois.",
    title: "specialty", subtitle: ["doctor", "clinic"], date: "date", filters: ["status", "specialty"], attachments: true,
    fields: [
      f("specialty", "Especialidade", "text", { ...req, suggestions: ["Medicina Geral e Familiar", "Ginecologia", "Medicina Dentária", "Dermatologia", "Oftalmologia", "Cardiologia"] }),
      f("doctor", "Médico"), f("clinic", "Clínica ou hospital"),
      f("date", "Data", "date", req), f("startTime", "Início", "time"), f("endTime", "Fim", "time"),
      f("address", "Morada", "text", more), f("contact", "Contactos", "text", more),
      select("status", "Estado", EVENT_STATUS, { initial: "agendado" }),
      f("followUpDate", "Próximo acompanhamento", "date"),
      f("reason", "Motivo da consulta", "textarea", secret),
      f("preparation", "Preparação necessária", "textarea", secret),
      f("notesBefore", "Notas pré-consulta", "textarea", secret),
      f("notesAfter", "Notas pós-consulta", "textarea", secret),
      f("recommendations", "Recomendações recebidas", "textarea", secret),
    ],
  },
  {
    key: "exames", plural: "Exames", singular: "Exame", female: false, intro: "Do pedido ao resultado, sempre à mão.",
    title: "name", subtitle: ["category", "entity"], date: "date", filters: ["category", "status"], attachments: true,
    fields: [
      f("name", "Tipo de exame", "text", { ...req, wide: true }),
      select("category", "Categoria", ["Análises clínicas", "Ecografia", "Radiografia", "TAC", "Ressonância magnética", "Eletrocardiograma", "Outro"], req),
      select("status", "Estado", ["solicitado", "agendado", "realizado", "resultado disponível"], { initial: "solicitado" }),
      f("date", "Data de realização", "date"), f("startTime", "Hora", "time"),
      f("entity", "Entidade responsável"), f("requestedBy", "Médico requisitante"),
      f("reason", "Motivo", "textarea", secret),
      f("results", "Valores do resultado", "textarea", { ...secret, hint: "Um por linha, no formato «Nome: valor unidade». Permite comparar exames." }),
      f("notes", "Notas", "textarea", secret),
    ],
  },
  {
    key: "medicacao", plural: "Medicação", singular: "Medicamento", female: false, intro: "Os teus medicamentos e as tomas de cada dia.",
    title: "name", subtitle: ["dosage", "frequency"], date: "startDate", filters: ["status"], attachments: true,
    fields: [
      f("name", "Nome comercial", "text", req), f("ingredient", "Princípio ativo"),
      f("dosage", "Dosagem"), f("form", "Forma farmacêutica", "text", { suggestions: ["Comprimido", "Cápsula", "Xarope", "Gotas", "Pomada", "Inalador", "Injetável"] }),
      f("quantity", "Quantidade por toma"), f("frequency", "Frequência"),
      f("times", "Horários", "times", { hint: "Separados por vírgulas, por exemplo 08:00, 20:00" }),
      f("stock", "Unidades em stock", "number", { min: 0, max: 100000, hint: "Desce uma unidade por cada toma registada." }),
      f("startDate", "Data de início", "date"), f("endDate", "Data de fim", "date"),
      select("status", "Estado", ["ativo", "suspenso", "concluído"], { initial: "ativo" }),
      f("prescriber", "Médico prescritor"), f("pharmacy", "Farmácia"),
      f("reason", "Motivo da toma", "textarea", secret), f("notes", "Notas", "textarea", secret),
    ],
  },
  {
    key: "vacinacao", plural: "Vacinação", singular: "Vacina", female: true, intro: "Histórico de vacinas e próximas doses.",
    title: "name", subtitle: ["dose", "place"], date: "date", filters: ["type"], attachments: true,
    fields: [
      f("name", "Nome", "text", req), f("type", "Tipo"),
      f("date", "Data de administração", "date"), f("dose", "Dose"),
      f("doseNumber", "Número da dose", "number", { min: 1, max: 50 }), f("batch", "Lote"),
      f("place", "Local de administração"), f("professional", "Profissional de saúde"),
      f("nextDoseDate", "Próxima dose prevista", "date"),
      f("notes", "Observações", "textarea", secret),
    ],
  },
  {
    key: "condicoes", plural: "Histórico clínico", singular: "Registo clínico", female: false, intro: "Condições, cirurgias, internamentos e antecedentes.",
    title: "name", subtitle: ["kind"], date: "date", filters: ["kind"], attachments: true,
    fields: [
      f("name", "Descrição", "text", { ...req, wide: true, secret: true }),
      select("kind", "Categoria", ["Condição de saúde", "Doença crónica", "Diagnóstico", "Cirurgia", "Internamento", "Tratamento", "Histórico familiar", "Alteração relevante"], req),
      f("date", "Data", "date"), f("notes", "Notas", "textarea", secret),
    ],
  },
  {
    key: "alergias", plural: "Alergias e intolerâncias", singular: "Alergia", female: true, intro: "O que importa saber numa urgência.",
    title: "name", subtitle: ["kind", "severity"], date: "date", filters: ["kind"],
    fields: [
      f("name", "Substância ou alimento", "text", { ...req, secret: true }),
      select("kind", "Tipo", ["Alergia", "Intolerância"], req),
      select("severity", "Gravidade indicada", ["ligeira", "moderada", "grave"]),
      f("date", "Desde", "date"), f("reaction", "Reação", "textarea", secret), f("notes", "Notas", "textarea", secret),
    ],
  },
  {
    key: "medidas", plural: "Registos de medições", singular: "Medição", female: true, intro: "Todos os valores registados.",
    title: "kind", subtitle: ["source"], date: "measuredAt", filters: ["kind"],
    fields: [
      select("kind", "Indicador", Object.entries(MEASURES).map(([value, m]) => ({ value, label: m.label })), req),
      f("measuredAt", "Data e hora", "datetime", req),
      f("value", "Valor", "number", { ...req, hint: "Na tensão arterial é a sistólica." }),
      f("value2", "Diastólica", "number", { hint: "Só para a tensão arterial." }),
      f("source", "Origem", "text", { suggestions: ["Em casa", "Consulta", "Farmácia", "Relógio"] }),
      f("notes", "Notas", "textarea", secret),
    ],
  },
  {
    key: "documentos", plural: "Documentos", singular: "Documento", female: false, intro: "O teu arquivo privado e cifrado.",
    title: "title", subtitle: ["category", "tags"], date: "date", filters: ["category"],
    fields: [
      f("file", "Ficheiro (PDF ou imagem, até 10 MB)", "file", { wide: true }),
      f("title", "Título", "text", req),
      select("category", "Categoria", DOC_CATEGORIES, req),
      f("date", "Data", "date"), f("expiresOn", "Válido até", "date"),
      f("tags", "Etiquetas", "text", { hint: "Separadas por vírgulas" }),
      f("notes", "Notas", "textarea", secret),
    ],
  },
  {
    key: "tarefas", plural: "Tarefas", singular: "Tarefa", female: true, intro: "O que há para fazer, por ordem de importância.",
    title: "title", subtitle: ["category", "priority"], date: "dueDate", filters: ["status", "priority", "category"], attachments: true,
    fields: [
      f("title", "Tarefa", "text", { ...req, wide: true }),
      select("priority", "Prioridade", ["alta", "média", "baixa"], { initial: "média" }),
      select("status", "Estado", ["por fazer", "em curso", "concluída"], { initial: "por fazer" }),
      f("dueDate", "Data limite", "date"), f("category", "Categoria", "text", { suggestions: ["Casa", "Trabalho", "Saúde", "Família"] }),
      select("recurrence", "Repetir", RECURRENCE, { initial: "nunca" }),
      f("reminderDays", "Lembrar (dias antes)", "number", { min: 0, max: 365 }),
      f("notes", "Notas", "textarea", secret),
    ],
  },
  {
    key: "listas", plural: "Compras e listas", singular: "Item", female: false, intro: "Compras, farmácia, coisas a tratar e as tuas listas.",
    title: "title", subtitle: ["list", "quantity"], filters: ["list"],
    fields: [
      f("title", "Item", "text", req),
      f("list", "Lista", "text", { ...req, initial: "Compras", suggestions: ["Compras", "Farmácia", "A tratar"] }),
      f("quantity", "Quantidade"), f("done", "Feito", "checkbox"),
    ],
  },
  {
    key: "datas", plural: "Datas importantes", singular: "Data importante", female: true, intro: "Aniversários, renovações e seguros.",
    title: "title", subtitle: ["category"], date: "date", filters: ["category"], attachments: true,
    fields: [
      f("title", "Título", "text", { ...req, wide: true }),
      select("category", "Categoria", ["Aniversário", "Comemoração", "Renovação de documento", "Seguro", "Consulta periódica", "Outro"], req),
      f("date", "Data", "date", req), f("yearly", "Repete todos os anos", "checkbox", { initial: "on" }),
      f("reminderDays", "Lembrar (dias antes)", "number", { min: 0, max: 365 }),
      f("notes", "Notas", "textarea", secret),
    ],
  },
  {
    key: "notas", plural: "Notas", singular: "Nota", female: true, intro: "Ideias e apontamentos rápidos.",
    title: "title", subtitle: ["tags"], filters: [], attachments: true,
    fields: [
      f("title", "Título", "text", { ...req, wide: true }),
      f("body", "Nota", "textarea", secret),
      f("tags", "Etiquetas", "text", { hint: "Separadas por vírgulas" }), f("pinned", "Fixar no topo", "checkbox"),
    ],
  },
  {
    key: "diario", plural: "Diário de bem-estar", singular: "Registo do diário", female: false, intro: "Privado. Só tu o vês.",
    title: "date", subtitle: ["mood"], date: "date", filters: ["mood"], attachments: true,
    fields: [
      f("date", "Dia", "date", req),
      select("mood", "Humor", MOODS.map((label, i) => ({ value: String(i + 1), label }))),
      select("energy", "Energia", SCALE), select("sleepQuality", "Qualidade do sono", SCALE),
      f("sleepHours", "Horas de sono", "number", { min: 0, max: 24 }),
      select("stress", "Stress", SCALE),
      f("notes", "Notas pessoais", "textarea", secret),
    ],
  },
  {
    key: "feminina", plural: "Registos de saúde feminina", singular: "Registo de saúde feminina", female: false, intro: "Rastreios, citologias, ecografias, contraceção e notas médicas.",
    title: "title", subtitle: ["kind", "place"], date: "date", filters: ["kind"], attachments: true,
    fields: [
      select("kind", "Tipo", WOMEN_KINDS, req),
      f("title", "Título", "text", { ...req, ...secret }),
      f("date", "Data (ou início)", "date", req),
      f("endDate", "Fim", "date", { hint: "Para contraceção que já terminou" }),
      f("place", "Local ou profissional"),
      f("nextDate", "Próxima data", "date", { hint: "Só se um profissional a tiver indicado" }),
      f("result", "Resultado", "textarea", { ...secret, hint: "Tal como está no relatório. A aplicação não o interpreta." }),
      f("notes", "Notas médicas", "textarea", secret),
    ],
  },
  {
    key: "gravidez", plural: "Gravidez", singular: "Registo de gravidez", female: false, intro: "Registo voluntário. Enquanto estiver em curso, as estimativas do ciclo ficam em pausa.",
    title: "title", subtitle: ["professional"], date: "date", filters: [], attachments: true,
    fields: [
      f("title", "Título", "text", { ...req, ...secret, wide: true }),
      f("date", "Início", "date", req),
      f("dueDate", "Data prevista do parto", "date", { hint: "A indicada pelo profissional" }),
      f("endDate", "Terminou em", "date"),
      f("professional", "Profissional ou unidade"),
      f("notes", "Notas", "textarea", secret),
    ],
  },
  {
    key: "habitos", plural: "Hábitos", singular: "Hábito", female: false, intro: "Pequenos objetivos diários.",
    title: "name", subtitle: ["unit"], filters: [],
    fields: [
      f("name", "Hábito", "text", req), f("unit", "Unidade", "text", { ...req, suggestions: ["copos", "minutos", "horas", "páginas", "vezes"] }),
      f("target", "Objetivo diário", "number", { ...req, min: 0, max: 100000 }),
      f("step", "Incremento por toque", "number", { ...req, min: 0, max: 100000, initial: "1" }),
    ],
  },
];

export const RESOURCES: Record<string, Resource> = Object.fromEntries(list.map((r) => [r.key, r]));

export const optionLabel = (field: Field | undefined, value: unknown): string => {
  const hit = field?.options?.find((o) => typeof o !== "string" && o.value === String(value));
  return hit && typeof hit !== "string" ? hit.label : String(value ?? "");
};

/** What can be created for the other accounts of this app at the same time: things one does, never results or records about one's body. */
export const SHAREABLE: readonly string[] = ["consultas", "exames", "eventos", "tarefas", "vacinacao", "medicacao", "datas"];
