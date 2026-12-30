"use client";
import { useEffect, useRef, useState } from "react";

export interface Series { name: string; color: string; values: (number | null)[] }
interface Props {
  label: string; x: number[]; series: Series[]; xTitle: string; unit: string;
  marker?: { x: number; y: number }; fmtX?: (n: number) => string;
}
const H = 250, L = 40, R = 14, T = 12, B = 40;

function ticks(max: number, count: number, min = 0) {
  const raw = (max - min) / count || 1, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) out.push(+v.toFixed(6));
  return { out, step };
}

export default function Chart({ label, x, series, xTitle, unit, marker, fmtX = String }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hit, setHit] = useState<number | null>(null);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width)));
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, []);

  const peak = Math.max(1, ...series.flatMap((s) => s.values.map((v) => v ?? 0)));
  const yt = ticks(peak, 4);
  const yMax = Math.ceil(peak / yt.step - 1e-9) * yt.step;
  const yTicks = ticks(yMax, 4).out;
  const x0 = x[0], x1 = x[x.length - 1];
  const px = (v: number) => L + ((v - x0) / (x1 - x0)) * (w - L - R);
  const py = (v: number) => T + (1 - v / yMax) * (H - T - B);
  const path = (vals: (number | null)[]) => {
    let d = "", pen = false;
    vals.forEach((v, i) => { if (v === null) { pen = false; return; } d += `${pen ? "L" : "M"}${px(x[i]).toFixed(1)},${py(v).toFixed(1)}`; pen = true; });
    return d;
  };
  const idx = hit === null ? null : Math.min(hit, x.length - 1);

  return (
    <div className="chart" ref={box}>
      <div className="legend">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>
      <div className="plot">
        <svg width={w} height={H} role="img" aria-label={`${label}. Use left and right arrow keys to read values.`} tabIndex={0}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const f = (e.clientX - r.left - L) / (w - L - R);
            setHit(Math.max(0, Math.min(x.length - 1, Math.round(f * (x.length - 1)))));
          }}
          onPointerLeave={() => setHit(null)} onBlur={() => setHit(null)}
          onKeyDown={(e) => {
            const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (d) { e.preventDefault(); setHit((h) => Math.max(0, Math.min(x.length - 1, (h ?? (d > 0 ? -1 : x.length)) + d))); }
          }}>
          {yTicks.map((v) => <g key={v}><line x1={L} x2={w - R} y1={py(v)} y2={py(v)} className={v === 0 ? "axis" : "grid"} />
            <text x={L - 8} y={py(v) + 4} textAnchor="end">{v}</text></g>)}
          {ticks(x1, w < 420 ? 4 : 7, x0).out.map((v) => <text key={v} x={px(v)} y={H - B + 18} textAnchor="middle">{fmtX(v)}</text>)}
          <text x={(L + w - R) / 2} y={H - 4} textAnchor="middle">{xTitle}</text>
          {[...series].reverse().map((s) => <path key={s.name} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
          {marker && marker.x >= x0 && marker.x <= x1 && <circle cx={px(marker.x)} cy={py(marker.y)} r={5} fill={series[0].color} className="ring" />}
          {idx !== null && <line x1={px(x[idx])} x2={px(x[idx])} y1={T} y2={H - B} className="cross" />}
          {idx !== null && series.map((s) => s.values[idx] !== null && <circle key={s.name} cx={px(x[idx])} cy={py(s.values[idx]!)} r={4} fill={s.color} className="ring" />)}
        </svg>
        {idx !== null && <div className="tip" style={px(x[idx]) > w / 2 ? { right: w - px(x[idx]) + 12 } : { left: px(x[idx]) + 12 }}>
          <div>{fmtX(x[idx])} {xTitle.match(/\((.+)\)/)?.[1]}</div>
          {series.map((s) => <p key={s.name}><i style={{ background: s.color }} /><b>{s.values[idx] === null ? "Not flyable" : `${s.values[idx]!.toFixed(0)} ${unit}`}</b> {s.name}</p>)}
        </div>}
      </div>
      <details><summary>Show as table</summary>
        <div className="scroll"><table><thead><tr><th>{xTitle}</th>{series.map((s) => <th key={s.name}>{s.name} ({unit})</th>)}</tr></thead>
          <tbody>{x.map((v, i) => <tr key={v}><td>{fmtX(v)}</td>{series.map((s) => <td key={s.name}>{s.values[i]?.toFixed(1) ?? "Not flyable"}</td>)}</tr>)}</tbody></table></div>
      </details>
    </div>
  );
}
