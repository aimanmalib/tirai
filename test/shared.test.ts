import { describe, expect, it } from "vitest";
import { decodeReadings, encodeReadings, occupiedSlots, simulateDay, fromHexStr, toHexStr, dayLabel } from "../src/shared/tirai.js";

const ID = "0x" + "ab".repeat(32) as `0x${string}`;

describe("simulated readings", () => {
  it("is the same for the same meter and day", () => {
    expect(simulateDay(ID, 20_424)).toEqual(simulateDay(ID, 20_424));
    expect(simulateDay(ID, 20_424).wh).not.toEqual(simulateDay(ID, 20_425).wh);
  });
  it("has 48 half-hour values and survives encoding", () => {
    const d = simulateDay(ID, 20_424);
    expect(d.wh).toHaveLength(48);
    expect(decodeReadings(encodeReadings(d))).toEqual(d);
  });
  it("shows the empty home in the readings, which is the privacy problem", () => {
    const occ = occupiedSlots(simulateDay(ID, 20_424));
    expect(occ.slice(16, 36).filter(Boolean).length).toBe(0); // away 08:00-18:00
    expect(occ.slice(36, 44).filter(Boolean).length).toBeGreaterThan(4); // evening at home
  });
  it("refuses anything that is not a day of readings", () => {
    expect(() => decodeReadings(new TextEncoder().encode('{"v":1,"wh":[1,2]}'))).toThrow();
  });
  it("round-trips hex and labels days in UTC", () => {
    expect(toHexStr(fromHexStr("0x00ff10"))).toBe("0x00ff10");
    expect(() => fromHexStr("0xzz")).toThrow();
    expect(dayLabel(20_424)).toBe("2025-12-02");
  });
});
