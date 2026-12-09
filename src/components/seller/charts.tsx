"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { peso, compactNumber } from "@/lib/money";

type Point = { day: string; value: number };

const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" });

/** Single-series daily bars (one hue, no legend) with hover tooltip. */
export function DailyBars({ data, kind, label, height = 240 }: { data: Point[]; kind: "money" | "count"; label: string; height?: number }) {
  const fmt = (v: number) => (kind === "money" ? peso(v, { short: true }) : v.toLocaleString("en-PH"));
  const tick = (v: number) => (kind === "money" ? `₱${compactNumber(v / 100)}` : compactNumber(v));
  return (
    <div style={{ height }} role="img" aria-label={`${label} per day, last ${data.length} days`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="0" />
          <XAxis dataKey="day" tickFormatter={fmtDay} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis tickFormatter={tick} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} width={48} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.6 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as Point;
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                  <p className="text-muted-foreground">{fmtDay(p.day)}</p>
                  <p className="font-semibold text-foreground">{label}: {fmt(p.value)}</p>
                </div>
              );
            }}
          />
          <Bar dataKey="value" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
