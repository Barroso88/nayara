import type { Settings } from "@/db/schema";

/** Shown before anyone is signed in; inside the app the person's own name is the brand. */
export const MALE_THEMES = ["azul", "marinho", "petroleo", "grafite", "noite"] as const;
export const FEMALE_THEMES = ["claro", "rosa", "verde", "bege", "amarelo"] as const;
/** The overall style of the app; the first is the one new accounts start with. */
export const LOOKS = ["suave", "ouro", "jardim", "perola", "revista", "mosaico", "onix", "seda"] as const;
/** Themes that suit anyone and are always offered. */
export const COMMON_THEMES = ["escuro", "sistema"] as const;

export const APP_NAME = "A Minha Agenda";
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || APP_NAME;

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar day as YYYY-MM-DD. */
export const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toDay(new Date());
export const nowLocal = () => {
  const d = new Date();
  return `${toDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const parseDay = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y!, m! - 1, d!, 12);
};
export const addDays = (s: string, n: number) => {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return toDay(d);
};
/** Month arithmetic that clamps to the last day (31 jan + 1 month = 28 fev). */
export const addMonths = (s: string, n: number) => {
  const d = parseDay(s);
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1, 12);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d.getDate(), last));
  return toDay(target);
};
export const daysBetween = (a: string, b: string) => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 864e5);

export function fmtDate(s: string | null | undefined, format: Settings["dateFormat"] = "longo") {
  if (!s) return "—";
  if (format === "iso") return s.slice(0, 10);
  const d = parseDay(s);
  // pt-PT's "short" month is numeric in ICU, so the written form is built here.
  return format === "curto"
    ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
    : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

const MONTHS = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];

export const fmtLongDay = (s: string) =>
  parseDay(s).toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" });

export const fmtNumber = (n: number) => n.toLocaleString("pt-PT", { maximumFractionDigits: 1 });

export type MeasureKind = keyof typeof MEASURES;
export const MEASURES = {
  peso: { label: "Peso", unit: "kg", min: 1, max: 500 },
  altura: { label: "Altura", unit: "cm", min: 30, max: 260 },
  gordura: { label: "Gordura corporal", unit: "%", min: 1, max: 80 },
  musculo: { label: "Massa muscular", unit: "kg", min: 1, max: 200 },
  abdominal: { label: "Circunferência abdominal", unit: "cm", min: 20, max: 300 },
  anca: { label: "Circunferência da anca", unit: "cm", min: 20, max: 300 },
  tensao: { label: "Tensão arterial", unit: "mmHg", min: 30, max: 300 },
  fc: { label: "Frequência cardíaca", unit: "bpm", min: 20, max: 300 },
  temperatura: { label: "Temperatura", unit: "°C", min: 25, max: 45 },
  spo2: { label: "Saturação de oxigénio", unit: "%", min: 40, max: 100 },
  glicemia: { label: "Glicemia", unit: "mg/dL", min: 10, max: 900 },
} as const;

/** Values are stored in the canonical unit above and converted at the edges. */
export function unitFor(kind: string, s: Settings) {
  const m = MEASURES[kind as MeasureKind];
  if (!m) return { unit: "", to: (v: number) => v, from: (v: number) => v };
  const conv = (unit: string, factor: number, offset = 0) => ({
    unit, to: (v: number) => v * factor + offset, from: (v: number) => (v - offset) / factor,
  });
  if ((kind === "peso" || kind === "musculo") && s.weightUnit === "lb") return conv("lb", 2.20462);
  if (kind === "temperatura" && s.temperatureUnit === "F") return conv("°F", 9 / 5, 32);
  if (kind === "glicemia" && s.glucoseUnit === "mmol/L") return conv("mmol/L", 1 / 18.0182);
  return conv(m.unit, 1);
}

export function fmtMeasure(m: { kind: string; value: number; value2?: number | null }, s: Settings) {
  const u = unitFor(m.kind, s);
  const v = fmtNumber(u.to(m.value));
  return `${m.kind === "tensao" && m.value2 ? `${v}/${fmtNumber(m.value2)}` : v} ${u.unit}`;
}

export const bmi = (kg: number, cm: number) => Math.round((kg / (cm / 100) ** 2) * 10) / 10;
