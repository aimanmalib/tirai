// Tirai's shared rules: the bytes every party signs, the readings format and the sealing purpose. Used by the
// browser (meter, utility console, auditor console), the relay server and the scripts, so all of them agree.
import { encodePacked, keccak256, type Hex } from "viem";

export const CHAIN_ID = "qorechain-diana";
export const EVM_CHAIN_ID = 9800;
/** QoreSeal purpose: part of what is sealed, so an envelope made for Tirai opens nowhere else (and vice versa). */
export const PURPOSE_READING = "tirai-reading-v1";
export const PURPOSE_AUDIT = "tirai-audit-v1";
export const SLOTS_PER_DAY = 48; // half-hourly, the common smart-meter interval
export const DAY_SECONDS = 86_400;

export type Addr = `0x${string}`;

export const enrolMessage = (evmChainId: number, ledger: Addr, nonce: bigint, meterId: Hex, householdKeyHash: Hex) =>
  encodePacked(
    ["string", "uint256", "address", "uint256", "bytes32", "bytes32"],
    ["Tirai:enrol:v1", BigInt(evmChainId), ledger, nonce, meterId, householdKeyHash],
  );

export const readingMessage = (evmChainId: number, ledger: Addr, meterId: Hex, day: number, envelopeHash: Hex) =>
  encodePacked(
    ["string", "uint256", "address", "bytes32", "uint64", "bytes32"],
    ["Tirai:reading:v1", BigInt(evmChainId), ledger, meterId, BigInt(day), envelopeHash],
  );

export const grantMessage = (
  evmChainId: number, ledger: Addr, meterId: Hex, auditor: Addr,
  fromDay: number, toDay: number, expiresAt: number, envelopeHash: Hex, nonce: bigint,
) =>
  encodePacked(
    ["string", "uint256", "address", "bytes32", "address", "uint64", "uint64", "uint64", "bytes32", "uint64"],
    ["Tirai:grant:v1", BigInt(evmChainId), ledger, meterId, auditor, BigInt(fromDay), BigInt(toDay), BigInt(expiresAt), envelopeHash, nonce],
  );

export const revokeMessage = (evmChainId: number, ledger: Addr, grantId: bigint, nonce: bigint) =>
  encodePacked(["string", "uint256", "address", "uint256", "uint64"], ["Tirai:revoke:v1", BigInt(evmChainId), ledger, grantId, nonce]);

export const toHexStr = (b: Uint8Array): Hex => `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
export function fromHexStr(h: string): Uint8Array {
  const s = h.startsWith("0x") ? h.slice(2) : h;
  if (s.length % 2 || /[^0-9a-fA-F]/.test(s)) throw new Error("not hex");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}
export const hashBytes = (b: Uint8Array): Hex => keccak256(b);
export const meterIdOf = (meterKey: Uint8Array): Hex => keccak256(meterKey);
export const dayOf = (unixSeconds: number) => Math.floor(unixSeconds / DAY_SECONDS);
export const dayLabel = (day: number) => new Date(day * DAY_SECONDS * 1000).toISOString().slice(0, 10);

/** One sealed day: what the utility reads after opening the envelope. Values are watt-hours per half hour. */
export interface DayReadings {
  v: 1;
  meterId: Hex;
  day: number;
  date: string;
  intervalMinutes: 30;
  wh: number[];
}

/** A small seeded random generator, so a meter's simulated day is the same every time it is shown. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export interface Household {
  /** Half-hour slots (0..47) when someone is home and awake. */
  away: [number, number];
  sleep: [number, number];
}

/**
 * Simulated half-hourly consumption for one day. The shape is what makes meter data sensitive: a flat base load while
 * the home is empty or asleep, and spikes (kettle, cooking, washing) while people are in.
 */
export function simulateDay(meterId: Hex, day: number, h: Household = { away: [16, 35], sleep: [0, 13] }): DayReadings {
  const r = rng(Number(BigInt(meterId) % 2_147_483_647n) ^ day);
  const wh: number[] = [];
  for (let slot = 0; slot < SLOTS_PER_DAY; slot++) {
    const base = 45 + Math.round(r() * 15); // fridge, router, standby: 90-120 W
    const away = slot >= h.away[0] && slot <= h.away[1];
    const asleep = slot >= h.sleep[0] && slot <= h.sleep[1];
    let v = base;
    if (!away && !asleep) {
      v += 60 + Math.round(r() * 120); // lights, TV, phone chargers
      if (slot === h.sleep[1] + 1 || slot === h.away[1] + 2) v += 700 + Math.round(r() * 300); // kettle, cooking
      if (slot === h.away[1] + 4) v += 900 + Math.round(r() * 200); // washing machine or oven
      if (r() < 0.12) v += 400 + Math.round(r() * 400);
    }
    wh.push(v);
  }
  return { v: 1, meterId, day, date: dayLabel(day), intervalMinutes: 30, wh };
}

export const encodeReadings = (d: DayReadings) => new TextEncoder().encode(JSON.stringify(d));

export function decodeReadings(bytes: Uint8Array): DayReadings {
  const d = JSON.parse(new TextDecoder().decode(bytes)) as DayReadings;
  if (d.v !== 1 || !Array.isArray(d.wh) || d.wh.length !== SLOTS_PER_DAY || d.wh.some((x) => !Number.isInteger(x) || x < 0)) {
    throw new Error("not a Tirai day of readings");
  }
  return d;
}

/** Which slots look occupied: what a snoop would learn from plaintext readings. */
export function occupiedSlots(d: DayReadings): boolean[] {
  const sorted = [...d.wh].sort((a, b) => a - b);
  const base = sorted[Math.floor(sorted.length / 4)]!;
  return d.wh.map((v) => v > base + 50);
}
