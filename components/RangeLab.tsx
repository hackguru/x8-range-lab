"use client";
import { useDeferredValue, useId, useMemo, useState } from "react";
import * as M from "@/lib/model";
import Chart from "./Chart";
import Planform from "./Planform";

function Slider({ label, value, set, min, max, step, unit, digits = 0, hint }: {
  label: string; value: number; set: (n: number) => void; min: number; max: number; step: number; unit?: string; digits?: number; hint?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label><output htmlFor={id}>{value.toFixed(digits)}{unit && ` ${unit}`}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={`${value.toFixed(digits)} ${unit ?? ""}`} onChange={(e) => set(+e.target.value)} />
      {hint && <small>{hint}</small>}
    </div>
  );
}
function Select<T extends string>({ label, value, set, options }: { label: string; value: T; set: (v: T) => void; options: [T, string][] }) {
  const id = useId();
  return <div className="field select"><label htmlFor={id}>{label}</label>
    <select id={id} value={value} onChange={(e) => set(e.target.value as T)}>{options.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>;
}
function Check({ label, value, set }: { label: string; value: boolean; set: (v: boolean) => void }) {
  return <label className="check"><input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} />{label}</label>;
}
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="stat"><dt>{label}</dt><dd>{value}</dd>{sub && <small>{sub}</small>}</div>;
}

const FAIL: Record<M.Failure, string> = {
  stall: "Too slow for this weight. The wing is past its usable lift, so fly faster or lose weight.",
  voltage: "The pack voltage is too low to spin this propeller fast enough at the end of the flight. Add cells in series, use a higher-KV motor, or add pitch.",
  current: "Cruise current is over the motor or battery limit. Use a larger pack or a smaller propeller.",
  headwind: "The headwind is as fast as the aircraft, so it makes no progress.",
  energy: "The climb and reserve use the whole battery. Add capacity or lower the reserve.",
};
const hm = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60) % 60).padStart(2, "0")} min`;
const span = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => +(a + ((b - a) * i) / (n - 1)).toFixed(3));
type Sweep = "payload" | "battery" | "altitude";

export default function RangeLab() {
  const [b, setB] = useState<M.Build>(M.STOCK);
  const [f, setF] = useState<M.Flight>(M.DEFAULT_FLIGHT);
  const [speed, setSpeed] = useState<number | null>(null); // null follows the best-range speed
  const [sweep, setSweep] = useState<Sweep>("payload");
  const ub = (p: Partial<M.Build>) => setB((o) => ({ ...o, ...p }));
  const uf = (p: Partial<M.Flight>) => setF((o) => ({ ...o, ...p }));

  const rho = M.airDensity(f), mass = M.totalMass(b, f), stall = M.stallSpeed(b, f);
  const at = (bb: M.Build, ff: M.Flight) => (speed === null ? M.best(bb, ff) : M.evaluate(bb, ff, speed));
  const r = at(b, f), stock = at(M.STOCK, f);
  const other = at(b, { ...f, polar: f.polar === "tunnel" ? "flight" : "tunnel" });
  const stat = M.staticThrust(b, rho), motor = M.MOTORS[b.motor], wing = M.wing(b);
  const delta = stock.range > 0 ? (r.range / stock.range - 1) * 100 : null;
  const alphaMin = M.evaluate(b, f, M.MAX_SPEED).alphaDeg, alphaMax = M.evaluate(b, f, stall).alphaDeg;

  const db = useDeferredValue(b), df = useDeferredValue(f);
  const bySpeed = useMemo(() => {
    const x = span(8, 30, 45), y = (bb: M.Build) => x.map((v) => { const e = M.evaluate(bb, df, v); return e.ok ? e.range : null; });
    return { x, mine: y(db), stock: y(M.STOCK) };
  }, [db, df]);
  const bySweep = useMemo(() => {
    const x = sweep === "payload" ? span(0, 3, 25) : sweep === "battery" ? span(4, 40, 37) : span(0, 4000, 21);
    const y = (bb: M.Build) => x.map((v) => {
      const e = sweep === "battery" ? M.best({ ...bb, capacityAh: v }, df)
        : M.best(bb, sweep === "payload" ? { ...df, payload: v } : { ...df, altitude: v, density: null });
      return e.ok ? e.range : null;
    });
    return { x, mine: y(db), stock: y(M.STOCK) };
  }, [db, df, sweep]);
  const ups = useMemo(() => M.upgrades(db, df), [db, df]);
  const upMax = Math.max(1, ...ups.map((u) => Math.abs(u.gain)));

  const warn: string[] = [];
  if (r.ok && r.v < stall * M.SPEED_MARGIN - 0.01) warn.push(`Only ${((r.v / stall - 1) * 100).toFixed(0)}% above stall. Keep at least 20% for gusts and turns.`);
  if (mass > 4.5) warn.push(`${mass.toFixed(1)} kg is heavier than any documented X8 flight I based this on (4.48 kg). Check spar strength and launch method.`);
  else if (mass > 3.5) warn.push(`${mass.toFixed(1)} kg is over the 3.5 kg maximum one retailer lists. Heavier X8s have flown, but check the spar and launch method.`);
  if (stat.amps > motor.maxA) warn.push(`Full throttle on the ground would draw about ${stat.amps.toFixed(0)} A, over the ${motor.maxA} A motor limit. Limit throttle or use a smaller propeller.`);
  if (stat.thrust < 0.5 * mass * M.G) warn.push(`Static thrust is only ${((stat.thrust / mass / M.G) * 100).toFixed(0)}% of weight. Hand launch would be marginal.`);
  if (b.staticMargin < 7) warn.push("Static margin is low. The aircraft will be sensitive in pitch and depends on the autopilot.");
  if (f.polar === "flight" && r.alphaDeg > M.ALPHA_VALID + 0.05) warn.push("This angle of attack is beyond the 12° that the flight-test data covers.");
  if (r.capped) warn.push(`Endurance is capped at ${M.MAX_HOURS} hours of daylight. The solar cells carry most of the load here.`);

  const mb = M.massBreakdown(b, f);
  const chain: [string, string][] = [
    ["Usable battery energy", `${r.energy.toFixed(0)} Wh of ${M.packEnergy(b).toFixed(0)} Wh`],
    ["Drag", `${r.drag.toFixed(2)} N`],
    ["Propeller", `${(r.prop.etaProp * 100).toFixed(0)}% at ${r.prop.rpm.toFixed(0)} rpm`],
    ["Motor", `${(r.prop.etaMotor * 100).toFixed(0)}% at ${r.prop.amps.toFixed(1)} A`],
    ["Speed controller", `${(r.prop.etaEsc * 100).toFixed(0)}%`],
    ["Payload and avionics", `${f.systemsW.toFixed(0)} W`],
    ["Solar input", `${r.solar.toFixed(0)} W`],
    ["Elevon trim", `${r.elevonDeg.toFixed(1)}°`],
    ["Drag coefficient", r.cd.toFixed(4)],
  ];

  return (
    <div className="app">
      <header>
        <h1>X8 Range Lab</h1>
        <div className="presets" role="group" aria-label="Load a build">
          {M.PRESETS.map((p) => <button key={p.name} aria-pressed={JSON.stringify(p.build) === JSON.stringify(b)} onClick={() => setB(p.build)}>{p.name}</button>)}
        </div>
      </header>

      <aside aria-label="Controls">
        <section>
          <h2>Flight</h2>
          <Slider label="Airspeed" value={r.v} set={setSpeed} min={8} max={M.MAX_SPEED} step={0.1} digits={1} unit="m/s" hint={`${(r.v * 3.6).toFixed(0)} km/h, stall at ${stall.toFixed(1)} m/s`} />
          <Slider label="Angle of attack" value={r.alphaDeg} set={(a) => setSpeed(M.alphaToSpeed(b, f, a))} min={alphaMin} max={alphaMax} step={0.05} digits={1} unit="°" hint="In level flight this sets the speed" />
          <button className="wide" disabled={speed === null} onClick={() => setSpeed(null)}>{speed === null ? "Following best-range speed" : "Use best-range speed"}</button>
          <Slider label="Payload" value={f.payload} set={(payload) => uf({ payload })} min={0} max={3} step={0.05} digits={2} unit="kg" />
          <Slider label="Headwind" value={f.headwind} set={(headwind) => uf({ headwind })} min={-10} max={15} step={0.5} digits={1} unit="m/s" hint="Negative is a tailwind" />
          <Slider label="Reserve kept in battery" value={f.reserve} set={(reserve) => uf({ reserve })} min={0} max={50} step={5} unit="%" />
        </section>

        <details open><summary>Air</summary>
          <Slider label="Altitude" value={f.altitude} set={(altitude) => uf({ altitude, density: null })} min={0} max={4000} step={50} unit="m" />
          <Slider label="Warmer than standard" value={f.tempOffset} set={(tempOffset) => uf({ tempOffset, density: null })} min={-30} max={30} step={1} unit="°C" />
          <Slider label="Air density" value={rho} set={(density) => uf({ density })} min={0.7} max={1.4} step={0.005} digits={3} unit="kg/m³" hint={f.density === null ? "Follows altitude and temperature" : "Set by hand. Move altitude or temperature to release it"} />
          <Slider label="Rising air" value={f.updraft} set={(updraft) => uf({ updraft })} min={-1} max={1.5} step={0.1} digits={1} unit="m/s" hint="Average over the whole flight" />
        </details>

        <details open><summary>Battery</summary>
          <Select label="Chemistry" value={b.chem} set={(chem) => ub({ chem })} options={Object.entries(M.CHEM).map(([k, c]) => [k as M.ChemKey, `${c.name}, ${c.whkg} Wh/kg`])} />
          <Slider label="Cells in series" value={b.series} set={(series) => ub({ series })} min={3} max={8} step={1} unit="S" />
          <Slider label="Capacity" value={b.capacityAh} set={(capacityAh) => ub({ capacityAh })} min={4} max={40} step={0.5} digits={1} unit="Ah" hint={`${M.packEnergy(b).toFixed(0)} Wh, ${M.packMass(b).toFixed(2)} kg`} />
          <Slider label="Battery health" value={f.health} set={(health) => uf({ health })} min={60} max={100} step={1} unit="%" hint="Lower it for age or cold" />
        </details>

        <details open><summary>Propulsion</summary>
          <Select label="Motor" value={b.motor} set={(m) => ub({ motor: m })} options={Object.entries(M.MOTORS).map(([k, m]) => [k as M.MotorKey, m.name])} />
          <Slider label="Propeller diameter" value={b.propD} set={(propD) => ub({ propD })} min={11} max={18} step={1} unit="in" />
          <Slider label="Propeller pitch" value={b.propP} set={(propP) => ub({ propP })} min={6} max={14} step={1} unit="in" />
        </details>

        <details open><summary>Airframe</summary>
          <Slider label="Added wingspan" value={b.spanExt} set={(spanExt) => ub({ spanExt })} min={0} max={0.8} step={0.05} digits={2} unit="m" />
          <Slider label="External drag" value={b.extraDrag} set={(extraDrag) => ub({ extraDrag })} min={0} max={150} step={5} unit="counts" hint="Cameras, antennas and mounts" />
          <Slider label="Static margin" value={b.staticMargin} set={(staticMargin) => ub({ staticMargin })} min={4} max={18} step={0.5} digits={1} unit="%" hint="Lower means centre of gravity further aft" />
          <Slider label="Airframe and avionics" value={b.airframeMass} set={(airframeMass) => ub({ airframeMass })} min={1.4} max={2.8} step={0.02} digits={2} unit="kg" />
          <Slider label="Solar cell area" value={b.solarArea} set={(solarArea) => ub({ solarArea })} min={0} max={0.45} step={0.05} digits={2} unit="m²" />
          <Check label="Smooth skin" value={b.finish} set={(finish) => ub({ finish })} />
          <Check label="Sealed elevon gaps" value={b.sealed} set={(sealed) => ub({ sealed })} />
          <Check label="Improved winglets" value={b.winglets} set={(winglets) => ub({ winglets })} />
        </details>

        <details><summary>More</summary>
          <Select label="Drag data" value={f.polar} set={(polar) => uf({ polar })} options={[["tunnel", "Wind tunnel, clean X8"], ["flight", "Flight test, worn X8"]]} />
          <Slider label="Payload and avionics power" value={f.systemsW} set={(systemsW) => uf({ systemsW })} min={0} max={60} step={1} unit="W" />
          <Slider label="Climb above launch" value={f.climb} set={(climb) => uf({ climb })} min={0} max={1500} step={10} unit="m" />
          <Slider label="Sunlight" value={f.irradiance} set={(irradiance) => uf({ irradiance })} min={0} max={1000} step={50} unit="W/m²" />
        </details>
      </aside>

      <main>
        <section className="hero" aria-live="polite">
          <div>
            <h2>Range, one way</h2>
            {r.ok ? <>
              <p className="big">{r.range.toFixed(0)} <span>km</span></p>
              <p>{delta === null ? "The stock X8 cannot fly this point." : Math.abs(delta) < 0.5 ? "Same as the stock X8 in these conditions." : <><b className={delta > 0 ? "up" : "down"}>{delta > 0 ? "+" : "−"}{Math.abs(delta).toFixed(0)}%</b> against the stock X8 at {stock.range.toFixed(0)} km{speed === null ? ", each at its own best speed" : ", at the same speed"}.</>}</p>
              <p className="muted">{other.ok ? <>{f.polar === "tunnel" ? "Flight-test" : "Wind-tunnel"} drag data gives {other.range.toFixed(0)} km. Plan between the two until you have logs from your own aircraft.</> : `The ${f.polar === "tunnel" ? "flight-test" : "wind-tunnel"} drag data has no solution at this speed.`}</p>
            </> : <><p className="big">Not flyable</p>{r.failures.map((x) => <p key={x}>{FAIL[x]}</p>)}</>}
          </div>
          <Planform spanExt={b.spanExt} solarArea={b.solarArea} span={wing.span} />
        </section>

        <dl className="stats">
          <Stat label="Endurance" value={r.ok ? hm(r.hours) : "None"} />
          <Stat label="Airspeed" value={`${r.v.toFixed(1)} m/s`} sub={`${(r.v * 3.6).toFixed(0)} km/h`} />
          <Stat label="Battery power" value={`${r.battery.toFixed(0)} W`} sub={Number.isFinite(r.whKm) ? `${r.whKm.toFixed(2)} Wh/km` : undefined} />
          <Stat label="Takeoff weight" value={`${mass.toFixed(2)} kg`} sub={`${((mb.battery / mass) * 100).toFixed(0)}% battery`} />
          <Stat label="Lift to drag" value={r.ld.toFixed(1)} sub={`${r.alphaDeg.toFixed(1)}° angle of attack`} />
        </dl>

        {warn.length > 0 && <ul className="warn">{warn.map((x) => <li key={x}><span aria-hidden>▲</span><b>Check</b> {x}</li>)}</ul>}

        <div className="pair">
          <section className="card"><h2>Range by airspeed</h2>
            <Chart label="Range in kilometres by airspeed" x={bySpeed.x} xTitle="Airspeed (m/s)" unit="km" marker={r.ok ? { x: r.v, y: r.range } : undefined}
              series={[{ name: "Your build", color: "var(--s1)", values: bySpeed.mine }, { name: "Stock X8", color: "var(--s2)", values: bySpeed.stock }]} />
          </section>
          <section className="card"><div className="head"><h2>Best range by</h2>
            <select aria-label="Best range by" value={sweep} onChange={(e) => setSweep(e.target.value as Sweep)}><option value="payload">payload</option><option value="battery">battery capacity</option><option value="altitude">altitude</option></select></div>
            <Chart label={`Best range in kilometres by ${sweep}`} x={bySweep.x} unit="km" xTitle={{ payload: "Payload (kg)", battery: "Capacity (Ah)", altitude: "Altitude (m)" }[sweep]}
              series={[{ name: "Your build", color: "var(--s1)", values: bySweep.mine }, { name: "Stock X8", color: "var(--s2)", values: bySweep.stock }]} />
          </section>
        </div>

        <section className="card"><h2>What to change next</h2>
          <p className="muted">Range gained by making one change to your current build, at best-range speed.</p>
          <ol className="ups">{ups.map((u) => <li key={u.id}>
            <div><b>{u.name}</b><small>{u.note}</small></div>
            <div className="bar" aria-hidden><i className={u.gain < 0 ? "neg" : ""} style={{ width: `${(Math.abs(u.gain) / upMax) * 100}%` }} /></div>
            <span className="num">{u.gain < 0 ? "−" : "+"}{Math.abs(u.gain).toFixed(1)} km</span>
            <button onClick={() => ub(u.patch)} aria-label={`Apply ${u.name}`}>Apply</button>
          </li>)}</ol>
        </section>

        <div className="pair">
          <section className="card"><h2>Where the energy goes</h2><table><tbody>{chain.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody></table></section>
          <section className="card"><h2>Weight</h2><table><tbody>
            {([["Airframe and avionics", mb.airframe], ["Airframe modifications", mb.mods], ["Motor, controller, propeller", mb.propulsion], ["Battery", mb.battery], ["Payload", mb.payload]] as [string, number][]).map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v.toFixed(2)} kg</td></tr>)}
            <tr className="total"><th scope="row">Total</th><td>{mass.toFixed(2)} kg</td></tr></tbody></table>
            <p className="muted">Static thrust about {stat.thrust.toFixed(0)} N at {stat.amps.toFixed(0)} A.</p></section>
        </div>

        <details className="card about"><summary>Where these numbers come from</summary>
          <p><b>Measured.</b> Clean drag, lift and trim from wind-tunnel work by <a href="https://github.com/krisgry/x8">Gryte et al., 2018</a>. Flight-test drag, 14x8 propeller curves and motor constants from <a href="https://doi.org/10.1007/s13272-025-00816-3">Løw-Hansen et al., 2025</a>.</p>
          <p><b>Estimated.</b> Battery energy density, the two alternative motors, other propeller sizes, and the drag and weight effect of every airframe modification. Use them to rank ideas, then measure.</p>
          <p><b>Left out.</b> Turns, gusts, control activity, battery bay volume, wing flutter and structural strength.</p>
        </details>
      </main>
    </div>
  );
}
