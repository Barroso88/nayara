"use client";

import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtDate } from "@/lib/format";

/** One measure per chart: cycle length and period duration live on different scales. */
export function CycleBars({ title, data, average }: { title: string; data: { start: string; days: number }[]; average: number | null }) {
  const tick = { fontSize: 11, fill: "var(--muted)" };
  return (
    <figure>
      <figcaption className="mb-2 text-sm font-semibold">{title}{average !== null && <span className="font-normal text-muted"> · média {average} dias</span>}</figcaption>
      <div className="h-48">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 18, right: 4, bottom: 0, left: -28 }}>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis dataKey="start" tickFormatter={(v: string) => fmtDate(v, "curto").slice(0, 5)} tick={tick} tickLine={false} axisLine={false} />
            <YAxis tick={tick} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip cursor={{ fill: "var(--cycle-soft)", opacity: 0.4 }}
              contentStyle={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 12, fontSize: 12 }}
              labelFormatter={(v) => `Início a ${fmtDate(String(v))}`} formatter={(v) => [`${v} dias`, title]} />
            {average !== null && <ReferenceLine y={average} stroke="var(--muted)" strokeDasharray="4 4" />}
            <Bar dataKey="days" fill="var(--cycle)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
              <LabelList dataKey="days" position="top" fontSize={11} fill="var(--muted)" />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
