"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { addDays, addMonths, fmtDate, fmtNumber, today } from "@/lib/format";

export type Series = { key: string; label: string; color: string };
export type Point = { at: string } & Record<string, number | string | null>;

const RANGES = [
  ["7 dias", () => addDays(today(), -7)], ["30 dias", () => addDays(today(), -30)],
  ["3 meses", () => addMonths(today(), -3)], ["6 meses", () => addMonths(today(), -6)],
  ["1 ano", () => addMonths(today(), -12)], ["Tudo", () => "0000"],
] as const;

export function TrendChart({ data, series, unit, initial = 2 }: { data: Point[]; series: Series[]; unit: string; initial?: number }) {
  const [range, setRange] = useState(initial);
  const since = RANGES[range]![1]();
  const shown = data.filter((p) => p.at.slice(0, 10) >= since);
  const change = series.flatMap((s) => {
    const values = shown.map((p) => p[s.key]).filter((v): v is number => typeof v === "number");
    return values.length > 1 ? [{ key: s.key, delta: values.at(-1)! - values[0]! }] : [];
  });
  return (
    <div>
      <div role="group" aria-label="Período" className="seg mb-3">
        {RANGES.map(([label], i) => (
          <button key={label} type="button" aria-pressed={i === range} onClick={() => setRange(i)}
>{label}</button>
        ))}
      </div>
      <div className="mb-2 flex flex-wrap gap-3 text-xs text-muted">
        {series.map((s) => {
          const c = change.find((x) => x.key === s.key);
          return (
            <span key={s.key} className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: s.color }} />{s.label}
              {c && <span>({c.delta > 0 ? "+" : ""}{fmtNumber(c.delta)} {unit} no período)</span>}
            </span>
          );
        })}
      </div>
      {shown.length ? (
        <div className="h-64">
          <ResponsiveContainer>
            <AreaChart data={shown} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="at" tickFormatter={(v: string) => fmtDate(v, "curto").slice(0, 5)} tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} />
              <Tooltip
                contentStyle={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 12, fontSize: 12 }}
                labelFormatter={(v) => fmtDate(String(v))}
                formatter={(v, name) => [`${fmtNumber(Number(v))} ${unit}`, name]} />
              {series.map((s) => (
                <Area key={s.key} fill={s.color} fillOpacity={0.12} dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} dot={shown.length < 40 ? { r: 2.5 } : false} type="monotone" connectNulls isAnimationActive={false} />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : <p className="py-12 text-center text-sm text-muted">Sem registos neste período.</p>}
    </div>
  );
}
