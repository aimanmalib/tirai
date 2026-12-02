import { bech32 } from "@scure/base";
import { getAddress } from "viem";
import type { Addr } from "../shared/tirai.js";

/** The 0x form of a qor1 address: the same 20 bytes. */
export function evmOfQor(qor: string): Addr {
  const bytes = bech32.fromWords(bech32.decode(qor as `${string}1${string}`).words);
  return getAddress(`0x${Buffer.from(bytes).toString("hex")}`);
}
