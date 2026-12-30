import { describe, expect, it } from "vitest";
import * as M from "../lib/model";
const F = M.DEFAULT_FLIGHT, S = M.STOCK;

describe("against published data", () => {
  it("reproduces the propulsion trace at 19 m/s, 3.6 N (Fig. 6: 4600 rpm, 0.23 Nm, about 115 W)", () => {
    const p = M.propulsion(S, 3.6, 19, 1.21);
    expect(Math.abs(p.rpm - 4600)).toBeLessThan(100);
    expect(p.shaft / (p.rpm * Math.PI / 30)).toBeCloseTo(0.23, 1);
    expect(p.power).toBeGreaterThan(105); expect(p.power).toBeLessThan(135);
  });
  it("reproduces the flight-test trim angle at 17.9 m/s (Eq. 38: 7.9 deg)", () => {
    const cl = 3.364 * M.G / (0.5 * 1.205 * 17.9 ** 2 * 0.75);
    expect(Math.abs(M.aero(S, "flight", cl).alpha * 180 / Math.PI - 7.9)).toBeLessThan(0.5);
  });
  it("stock mass matches the 3.364 kg test aircraft", () => {
    expect(Math.abs(M.totalMass(S, F) - 3.364)).toBeLessThan(0.02);
  });
  it("sea-level standard density", () => {
    expect(M.airDensity({ ...F, altitude: 0 })).toBeCloseTo(1.225, 3);
    expect(M.airDensity({ ...F, altitude: 2000 })).toBeCloseTo(1.0065, 2);
  });
});

describe("physical behaviour", () => {
  const r = M.best(S, F);
  it("stock numbers are plausible", () => {
    expect(r.ld).toBeGreaterThan(6); expect(r.ld).toBeLessThan(12);
    expect(r.prop.etaProp).toBeGreaterThan(0.5); expect(r.prop.etaProp).toBeLessThan(0.8);
    expect(r.range).toBeGreaterThan(40); expect(r.range).toBeLessThan(120);
  });
  it("energy balances", () => {
    expect(r.battery * r.hours).toBeCloseTo(r.energy, 6);
    expect(r.whKm * r.range).toBeCloseTo(r.energy, 6);
  });
  it("payload, headwind and the flight polar all cut range", () => {
    expect(M.best(S, { ...F, payload: 1 }).range).toBeLessThan(r.range);
    expect(M.best(S, { ...F, headwind: 5 }).range).toBeLessThan(r.range);
    expect(M.best(S, { ...F, polar: "flight" }).range).toBeLessThan(r.range);
  });
  it("angle of attack and speed round-trip", () => {
    for (const polar of ["tunnel", "flight"] as const) {
      const f = { ...F, polar };
      expect(M.alphaToSpeed(S, f, M.evaluate(S, f, 16).alphaDeg)).toBeCloseTo(16, 6);
    }
  });
  it("refuses unflyable points", () => {
    expect(M.evaluate(S, F, 7).failures).toContain("stall");
    expect(M.evaluate(S, { ...F, headwind: 20 }, 15).failures).toContain("headwind");
    expect(M.evaluate({ ...S, series: 3 }, F, 34).failures).toContain("voltage");
  });
  it("caps solar endurance", () => {
    const s = M.best({ ...S, solarArea: 0.5 }, { ...F, irradiance: 1000 });
    expect(s.hours).toBeLessThanOrEqual(M.MAX_HOURS);
    expect(Number.isFinite(s.range)).toBe(true);
  });
  it("every preset flies and beats the one before", () => {
    const x = M.PRESETS.map((p) => M.best(p.build, F));
    expect(x.every((y) => y.ok)).toBe(true);
    expect(x[1].range).toBeGreaterThan(x[0].range); expect(x[2].range).toBeGreaterThan(x[1].range);
  });
  it("presets respect motor current, launch thrust and the fitted angle range", () => {
    for (const { build } of M.PRESETS) {
      const s = M.staticThrust(build, 1.225);
      expect(s.amps).toBeLessThanOrEqual(M.MOTORS[build.motor].maxA);
      expect(s.thrust).toBeGreaterThan(0.5 * M.totalMass(build, F) * M.G);
      expect(M.best(build, { ...F, polar: "flight" }).alphaDeg).toBeLessThanOrEqual(M.ALPHA_VALID + 0.01);
    }
  });
  it("suggested upgrades report the gain you get by applying them", () => {
    const base = M.best(S, F).range;
    for (const u of M.upgrades(S, F)) expect(M.best({ ...S, ...u.patch }, F).range - base).toBeCloseTo(u.gain, 9);
  });
});
