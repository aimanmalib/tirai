// This browser's meter and household keys. Seeds stay in this browser's storage; when storage is blocked they live
// for this page only. Nothing here is sent anywhere except the PUBLIC keys and signatures.
import { pqKeyFromSeed, type PqKeyPair } from "@qorechain/qoresign";
import { fromHexStr, meterIdOf, toHexStr } from "../shared/tirai.js";
import type { Hex } from "viem";

const KEY = "tirai.home.v1";

export interface Saved {
  meterSeed: string;
  homeSeed: string;
  enrolTx?: string;
}

export interface Home {
  saved: Saved;
  meter: PqKeyPair;
  household: PqKeyPair;
  meterId: Hex;
}

let memory: Saved | undefined;

function read(): Saved | undefined {
  try {
    const s = localStorage.getItem(KEY);
    if (s) return JSON.parse(s);
  } catch { /* blocked */ }
  return memory;
}

export function save(s: Saved) {
  memory = s;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* blocked */ }
}

export function forget() {
  memory = undefined;
  try { localStorage.removeItem(KEY); } catch { /* blocked */ }
}

const seed = () => toHexStr(crypto.getRandomValues(new Uint8Array(32)));

export function load(): Home | undefined {
  const s = read();
  return s ? expand(s) : undefined;
}

export function create(): Home {
  const s = { meterSeed: seed(), homeSeed: seed() };
  return expand(s);
}

function expand(s: Saved): Home {
  const meter = pqKeyFromSeed(fromHexStr(s.meterSeed));
  const household = pqKeyFromSeed(fromHexStr(s.homeSeed));
  return { saved: s, meter, household, meterId: meterIdOf(meter.publicKey) };
}
