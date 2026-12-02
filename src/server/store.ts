// The envelope store. The chain keeps only hashes; the sealed bytes live here so the utility and the auditor can
// fetch them. Everything in it is ciphertext, signatures and public keys: losing it loses no secret, and anyone can
// check each envelope against its hash on chain. One JSON line per record, appended.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface ReadingRecord {
  kind: "reading";
  meterId: string;
  meterKey: string;
  day: number;
  envelope: string; // "qoreseal:..." text
  envelopeHash: string;
  sig: string;
  tx: string;
  at: string;
}

export interface GrantRecord {
  kind: "grant";
  grantId: number;
  meterId: string;
  auditor: string;
  fromDay: number;
  toDay: number;
  expiresAt: number;
  envelope: string;
  envelopeHash: string;
  tx: string;
  at: string;
}

export interface RevokeRecord {
  kind: "revoke";
  grantId: number;
  tx: string;
  at: string;
}

export interface EnrolRecord {
  kind: "enrol";
  meterId: string;
  tx: string;
  at: string;
}

export type StoreRecord = ReadingRecord | GrantRecord | RevokeRecord | EnrolRecord;

export class Store {
  private records: StoreRecord[] = [];
  private readonly file: string;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, "records.jsonl");
    if (existsSync(this.file)) {
      for (const line of readFileSync(this.file, "utf8").split("\n")) {
        if (!line.trim()) continue;
        try {
          this.records.push(JSON.parse(line));
        } catch {
          /* a torn last line after a crash: skip it */
        }
      }
    }
  }

  add(r: StoreRecord): void {
    appendFileSync(this.file, JSON.stringify(r) + "\n");
    this.records.push(r);
  }

  /** Newest first. */
  readings(limit = 50, meterId?: string): ReadingRecord[] {
    const out: ReadingRecord[] = [];
    for (let i = this.records.length - 1; i >= 0 && out.length < limit; i--) {
      const r = this.records[i]!;
      if (r.kind === "reading" && (!meterId || r.meterId === meterId)) out.push(r);
    }
    return out;
  }

  grants(limit = 50, meterId?: string): (GrantRecord & { revokedTx?: string })[] {
    const revoked = new Map<number, string>();
    for (const r of this.records) if (r.kind === "revoke") revoked.set(r.grantId, r.tx);
    const out: (GrantRecord & { revokedTx?: string })[] = [];
    for (let i = this.records.length - 1; i >= 0 && out.length < limit; i--) {
      const r = this.records[i]!;
      if (r.kind === "grant" && (!meterId || r.meterId === meterId)) out.push({ ...r, revokedTx: revoked.get(r.grantId) });
    }
    return out;
  }

  counts() {
    const c = { enrol: 0, reading: 0, grant: 0, revoke: 0 };
    for (const r of this.records) c[r.kind]++;
    return c;
  }
}
