/**
 * Skywalker X8 steady-flight range model.
 *
 * [WT]  Gryte et al. (2018), wind tunnel + XFLR: github.com/krisgry/x8, x8_param.mat
 * [FT]  Low-Hansen et al. (2025), flight test: doi.org/10.1007/s13272-025-00816-3
 * [EST] Engineering estimate, not measured on an X8.
 */
export const G = 9.80665;
const S0 = 0.75, B0 = 2.1, AR0 = (B0 * B0) / S0; // [WT]
const TIP_CHORD = 0.22; // [EST]
export const CL_MAX = 0.85; // [EST] trimmed CL near 12 deg, the edge of the identified range
export const SPEED_MARGIN = 1.2; // slowest recommended cruise, as a multiple of stall speed
export const MAX_SPEED = 35;
export const ALPHA_VALID = 12; // deg, upper edge of the flight-test identification
export const MAX_HOURS = 10; // solar builds can exceed this; range is capped here

const WT = { cl0: 0.0867, cla: 4.0203, clde: 0.2781, cm0: 0.02275, cmde: -0.2292,
  cd0: 0.0197, cd1: 0.07909, cd2: 1.05547, cdde: 0.06335 };
// The paper adds -0.217*CT to CD. It is folded into cd0 here at the cruise value CT = 0.033.
const FT = { cl0: -0.077, cla: 2.573, clde: 1.369, cm0: 0.027, cma: -0.274, cmde: -0.276,
  cd0: 0.058 - 0.217 * 0.033, k1: -0.034, k2: 0.225 };
export const STOCK_STATIC_MARGIN = (0.4629 / WT.cla) * 100;

export type Polar = "tunnel" | "flight";
export type ChemKey = "lipo" | "liion" | "silicon";
export type MotorKey = "a40" | "lowkv" | "large";

/** whkg: pack level. rAh: cell resistance times capacity (ohm Ah). All [EST] class values. */
export const CHEM: Record<ChemKey, { name: string; vNom: number; vLow: number; whkg: number; rAh: number; maxC: number }> = {
  lipo: { name: "LiPo", vNom: 3.7, vLow: 3.4, whkg: 160, rAh: 0.015, maxC: 25 },
  liion: { name: "Li-ion 21700", vNom: 3.6, vLow: 3.0, whkg: 235, rAh: 0.07, maxC: 8 },
  silicon: { name: "Silicon-anode Li-ion", vNom: 3.45, vLow: 2.9, whkg: 350, rAh: 0.12, maxC: 3 },
};
/** Mass includes ESC and propeller. a40 kv and r are [FT]; everything else is [EST]. */
export const MOTORS: Record<MotorKey, { name: string; kv: number; r: number; i0: number; mass: number; maxA: number }> = {
  a40: { name: "Hacker A40-12S, KV610", kv: 610, r: 0.017, i0: 1.0, mass: 0.33, maxA: 70 },
  lowkv: { name: "Same size, KV430", kv: 430, r: 0.034, i0: 0.7, mass: 0.33, maxA: 50 },
  large: { name: "Larger 50-class, KV380", kv: 380, r: 0.022, i0: 0.9, mass: 0.45, maxA: 65 },
};

export interface Build {
  chem: ChemKey; series: number; capacityAh: number;
  motor: MotorKey; propD: number; propP: number;
  spanExt: number; winglets: boolean; finish: boolean; sealed: boolean;
  extraDrag: number; // drag counts, 1 count = 0.0001 CD
  staticMargin: number; // % chord
  solarArea: number; // m2
  airframeMass: number; // airframe, servos and avionics, kg
}
export interface Flight {
  payload: number; systemsW: number; altitude: number; tempOffset: number;
  density: number | null; // manual override
  headwind: number; updraft: number; climb: number; reserve: number; health: number;
  irradiance: number; polar: Polar;
}

export const STOCK: Build = {
  chem: "lipo", series: 4, capacityAh: 10, motor: "a40", propD: 14, propP: 8,
  spanExt: 0, winglets: false, finish: false, sealed: false, extraDrag: 40,
  staticMargin: 11.5, solarArea: 0, airframeMass: 1.86,
};
export const DEFAULT_FLIGHT: Flight = {
  payload: 0.25, systemsW: 8, altitude: 100, tempOffset: 0, density: null, headwind: 0,
  updraft: 0, climb: 120, reserve: 20, health: 95, irradiance: 700, polar: "tunnel",
};

export function airDensity(f: Flight): number {
  if (f.density !== null) return f.density;
  const tIsa = 288.15 - 0.0065 * f.altitude;
  const p = 101325 * Math.pow(tIsa / 288.15, 5.25588);
  return p / (287.053 * (tIsa + f.tempOffset));
}

export function packEnergy(b: Build) { return b.series * CHEM[b.chem].vNom * b.capacityAh; }
export function packMass(b: Build) { return packEnergy(b) / CHEM[b.chem].whkg; }
export function massBreakdown(b: Build, f: Flight) {
  return {
    airframe: b.airframeMass,
    mods: b.spanExt * 0.35 + (b.winglets ? 0.04 : 0) + (b.finish ? 0.08 : 0) + (b.sealed ? 0.01 : 0) + b.solarArea * 0.7,
    propulsion: MOTORS[b.motor].mass,
    battery: packMass(b),
    payload: f.payload,
  };
}
export function totalMass(b: Build, f: Flight) {
  return Object.values(massBreakdown(b, f)).reduce((a, x) => a + x, 0);
}

export function wing(b: Build) {
  const span = B0 + b.spanExt, area = S0 + b.spanExt * TIP_CHORD;
  return { span, area, ar: (span * span) / area };
}

/** Linear trimmed lift curve CL = c0 + slope * alpha, with elevons holding zero pitching moment. */
function trimmedLift(b: Build, polar: Polar) {
  const { ar } = wing(b);
  const slopeScale = ar / (ar + 2) / (AR0 / (AR0 + 2));
  const p = polar === "tunnel" ? WT : FT;
  const cla = p.cla * slopeScale;
  // The flight-test fit is only meaningful at the CG it was flown with.
  const cma = polar === "tunnel" ? -(b.staticMargin / 100) * cla : FT.cma * slopeScale;
  const k = p.clde / -p.cmde;
  return { c0: p.cl0 + k * p.cm0, slope: cla + k * cma, cma, slopeScale };
}

export function aero(b: Build, polar: Polar, cl: number) {
  const { area, ar } = wing(b);
  const t = trimmedLift(b, polar);
  const alpha = (cl - t.c0) / t.slope;
  const induced = (AR0 / ar) * (b.winglets ? 0.95 : 1);
  // About 65% of parasite drag scales with wing area; the rest is fuselage. [EST]
  const skin = (0.65 + (0.35 * S0) / area) * (b.finish ? 0.92 : 1) * (b.sealed ? 0.97 : 1);
  const extra = (b.extraDrag * 1e-4 * S0) / area;
  let cd: number, elevon: number;
  if (polar === "tunnel") {
    elevon = (WT.cm0 + t.cma * alpha) / -WT.cmde;
    cd = WT.cd0 * skin + WT.cd1 * alpha + WT.cd2 * t.slopeScale ** 2 * induced * alpha ** 2 + WT.cdde * Math.abs(elevon) + extra;
  } else {
    elevon = (FT.cm0 + t.cma * alpha) / -FT.cmde;
    cd = FT.cd0 * skin + FT.k1 * cl + FT.k2 * induced * cl * cl + extra;
  }
  return { alpha, elevon, cd };
}

/** Propeller curves [FT] for the 14x8, moved to other sizes by pitch ratio [EST]. */
function propCoeffs(j: number, d: number, p: number) {
  const r = p / d / (8 / 14), x = j / r;
  const ct = 0.14 - 0.03 * x - 0.237 * x ** 2 + 0.0847 * x ** 3;
  const cq = 0.0082 + 0.0112 * x - 0.0211 * x ** 2;
  return { ct: ct * r ** 0.6, cq: Math.max(cq, 0.0008) * r ** 1.45 };
}
const J_ZERO = 0.83; // zero-thrust advance ratio at the 14x8 pitch ratio

export function propulsion(b: Build, thrust: number, v: number, rho: number) {
  if (thrust <= 0) return { power: 0, shaft: 0, volts: 0, amps: 0, rpm: 0, etaProp: 0, etaMotor: 0, etaEsc: 0 };
  const d = b.propD * 0.0254, r = b.propP / b.propD / (8 / 14);
  let lo = v / (d * J_ZERO * r), hi = 600;
  for (let i = 0; i < 40; i++) {
    const n = (lo + hi) / 2;
    if (rho * d ** 4 * n * n * propCoeffs(v / (n * d), b.propD, b.propP).ct < thrust) lo = n; else hi = n;
  }
  const n = hi, w = 2 * Math.PI * n, m = MOTORS[b.motor], ke = 60 / (2 * Math.PI * m.kv);
  const torque = rho * d ** 5 * n * n * propCoeffs(v / (n * d), b.propD, b.propP).cq;
  const amps = torque / ke + m.i0, volts = w * ke + amps * m.r;
  const duty = Math.min(1, volts / (b.series * CHEM[b.chem].vNom));
  const etaEsc = 0.98 - 0.05 * (1 - duty); // [EST]
  const shaft = torque * w, elec = volts * amps;
  return { power: elec / etaEsc, shaft, volts, amps, rpm: n * 60, etaProp: (thrust * v) / shaft, etaMotor: shaft / elec, etaEsc };
}

/** Full-throttle static check, for launch thrust and motor current. */
export function staticThrust(b: Build, rho: number) {
  const m = MOTORS[b.motor], ke = 60 / (2 * Math.PI * m.kv), d = b.propD * 0.0254;
  const c = propCoeffs(0, b.propD, b.propP), vb = b.series * CHEM[b.chem].vNom;
  const rPack = (b.series * CHEM[b.chem].rAh) / b.capacityAh;
  let lo = 0, hi = 600, amps = 0;
  for (let i = 0; i < 40; i++) {
    const n = (lo + hi) / 2;
    amps = (rho * d ** 5 * n * n * c.cq) / ke + m.i0;
    if (2 * Math.PI * n * ke + amps * (m.r + rPack) < vb) lo = n; else hi = n;
  }
  return { thrust: rho * d ** 4 * lo * lo * c.ct, amps };
}

export function stallSpeed(b: Build, f: Flight) {
  return Math.sqrt((2 * totalMass(b, f) * G) / (airDensity(f) * wing(b).area * CL_MAX));
}
export function alphaToSpeed(b: Build, f: Flight, alphaDeg: number) {
  const t = trimmedLift(b, f.polar);
  const cl = t.c0 + (t.slope * alphaDeg * Math.PI) / 180;
  if (cl <= 0) return MAX_SPEED;
  return Math.min(MAX_SPEED, Math.sqrt((2 * totalMass(b, f) * G) / (airDensity(f) * wing(b).area * cl)));
}

export type Failure = "stall" | "voltage" | "current" | "headwind" | "energy";

export function evaluate(b: Build, f: Flight, v: number) {
  const rho = airDensity(f), m = totalMass(b, f), w = m * G, { area } = wing(b), chem = CHEM[b.chem];
  const q = 0.5 * rho * v * v, cl = w / (q * area);
  const a = aero(b, f.polar, cl), drag = a.cd * q * area;
  const thrust = drag - (w * f.updraft) / v;
  const prop = propulsion(b, thrust, v, rho);
  const solar = b.solarArea * f.irradiance * 0.22 * 0.85; // [EST] cell and MPPT efficiency
  const net = Math.max(0, prop.power + f.systemsW - solar);
  // The battery supplies `net` through its own resistance: Voc*I - I^2*R = net
  const voc = b.series * chem.vNom, rPack = (b.series * chem.rAh) / b.capacityAh;
  const disc = voc * voc - 4 * rPack * net;
  const amps = disc > 0 ? (voc - Math.sqrt(disc)) / (2 * rPack) : Infinity;
  const battery = voc * amps;
  const energy = packEnergy(b) * (f.health / 100) * (1 - f.reserve / 100) - (w * f.climb) / 0.5 / 3600;
  const ground = v - f.headwind;
  const failures: Failure[] = [];
  if (cl > CL_MAX) failures.push("stall");
  if (prop.volts > b.series * chem.vLow - prop.amps * rPack) failures.push("voltage");
  if (amps > chem.maxC * b.capacityAh || prop.amps > MOTORS[b.motor].maxA) failures.push("current");
  if (ground <= 0) failures.push("headwind");
  if (energy <= 0) failures.push("energy");
  const ok = failures.length === 0;
  const uncapped = ok ? energy / battery : 0;
  const hours = Math.min(MAX_HOURS, uncapped);
  return {
    v, cl, alphaDeg: (a.alpha * 180) / Math.PI, elevonDeg: (a.elevon * 180) / Math.PI, cd: a.cd, ld: cl / a.cd,
    drag, thrust, prop, solar, battery, amps, energy, hours, capped: uncapped > MAX_HOURS,
    range: hours * ground * 3.6, whKm: ground > 0 ? battery / (ground * 3.6) : Infinity, failures, ok,
  };
}
export type Result = ReturnType<typeof evaluate>;

/** Slowest cruise worth recommending: stall margin, and inside the angle range the flight polar was fitted to. */
export function minCruise(b: Build, f: Flight) {
  const margin = stallSpeed(b, f) * SPEED_MARGIN;
  return f.polar === "flight" ? Math.max(margin, alphaToSpeed(b, f, ALPHA_VALID)) : margin;
}

/** Best-range speed at or above the slowest recommended cruise. */
export function best(b: Build, f: Flight, step = 0.5): Result {
  const vMin = minCruise(b, f);
  let top = evaluate(b, f, vMin);
  for (let v = vMin + step; v <= MAX_SPEED; v += step) {
    const r = evaluate(b, f, v);
    if (r.range > top.range) top = r;
  }
  return top;
}

/** Propeller with the longest range that also keeps launch thrust and motor current acceptable. */
export function bestProp(b: Build, f: Flight): Partial<Build> {
  const rho = airDensity(f), w = totalMass(b, f) * G;
  let top = -1, pick: Partial<Build> = { propD: b.propD, propP: b.propP };
  for (let propD = 11; propD <= 18; propD++) for (let propP = 6; propP <= 14; propP++) {
    if (propP / propD < 0.45 || propP / propD > 0.9) continue; // outside this the scaling is not credible
    const c = { ...b, propD, propP }, s = staticThrust(c, rho);
    if (s.amps > MOTORS[b.motor].maxA || s.thrust < 0.5 * w) continue;
    const r = best(c, f, 2).range;
    if (r > top) { top = r; pick = { propD, propP }; }
  }
  return pick;
}

/** Same battery mass, different chemistry. */
export function swapChem(b: Build, chem: ChemKey): Partial<Build> {
  const ah = (packMass(b) * CHEM[chem].whkg) / (b.series * CHEM[chem].vNom);
  return { chem, capacityAh: Math.round(ah * 2) / 2 };
}

export interface Upgrade { id: string; name: string; note: string; patch: Partial<Build>; range: number; gain: number }

export function upgrades(b: Build, f: Flight): Upgrade[] {
  const base = best(b, f).range;
  const prop = bestProp(b, f), more = Math.min(40, Math.round(b.capacityAh * 1.25 * 2) / 2);
  const list: Omit<Upgrade, "range" | "gain">[] = [
    { id: "liion", name: "Li-ion 21700 pack", note: "Same battery weight, more energy, lower peak current", patch: swapChem(b, "liion") },
    { id: "silicon", name: "Silicon-anode pack", note: "Same battery weight, costly, low peak current", patch: swapChem(b, "silicon") },
    { id: "cap", name: `Battery up to ${more} Ah`, note: "25% more capacity, raises weight and stall speed", patch: { capacityAh: more } },
    { id: "prop", name: `${prop.propD}x${prop.propP} propeller`, note: "Best match for this motor and voltage", patch: prop },
    { id: "motor", name: "Larger low-KV motor", note: "Less resistive loss, 120 g heavier", patch: { motor: "large" } },
    { id: "clean", name: "Clean up external drag", note: "Bury antennas, fair the camera", patch: { extraDrag: 0 } },
    { id: "finish", name: "Smooth skin", note: "Laminate and fill the foam, about 80 g", patch: { finish: true } },
    { id: "sealed", name: "Seal elevon gaps", note: "Tape or flexible hinge seal", patch: { sealed: true } },
    { id: "winglets", name: "Improved winglets", note: "Estimated 5% less induced drag", patch: { winglets: true } },
    { id: "span", name: "Tip extensions, +0.4 m", note: "Needs a stiffer spar and a flutter check", patch: { spanExt: Math.max(b.spanExt, 0.4) } },
    { id: "cg", name: "CG aft, 7% margin", note: "Less trim drag, twitchier in pitch", patch: { staticMargin: Math.min(b.staticMargin, 7) } },
    { id: "light", name: "Remove 200 g", note: "Lighter wiring, mounts and avionics", patch: { airframeMass: Math.max(1.4, b.airframeMass - 0.2) } },
    { id: "solar", name: "Solar cells, 0.3 m²", note: "Daylight only, set by the sunlight control", patch: { solarArea: Math.max(b.solarArea, 0.3) } },
  ];
  return list
    .filter((u) => Object.entries(u.patch).some(([k, val]) => b[k as keyof Build] !== val))
    .map((u) => { const range = best({ ...b, ...u.patch }, f).range; return { ...u, range, gain: range - base }; })
    .sort((x, y) => y.gain - x.gain);
}

export const PRESETS: { name: string; build: Build }[] = [
  { name: "Stock", build: STOCK },
  { name: "Li-ion swap", build: { ...STOCK, ...swapChem(STOCK, "liion"), extraDrag: 15, sealed: true } },
  { name: "Long range", build: { ...STOCK, chem: "liion", series: 6, capacityAh: 15, motor: "large", propD: 14, propP: 12,
    extraDrag: 10, sealed: true, finish: true, winglets: true, spanExt: 0.4, staticMargin: 8 } },
];
