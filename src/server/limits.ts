// Write limits for the public demo: per visitor address and per day for the whole site, so the relay's test QOR
// lasts through judging. Values come from config/limits.json.
export interface Limits {
  perIpWrites: number;
  perIpWindowMinutes: number;
  dailyWrites: number;
  commitsPerMeter: number;
}

export class RateLimiter {
  private hits = new Map<string, number[]>();
  private day = "";
  private dayCount = 0;
  constructor(private readonly l: Limits, private readonly now = () => Date.now()) {}

  /** Undefined when allowed (and counted), otherwise the reason. */
  take(ip: string): string | undefined {
    const t = this.now();
    const today = new Date(t).toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.dayCount = 0;
    }
    if (this.dayCount >= this.l.dailyWrites) return "the demo has used today's transactions; it resets at 00:00 UTC";
    const since = t - this.l.perIpWindowMinutes * 60_000;
    const mine = (this.hits.get(ip) ?? []).filter((x) => x > since);
    if (mine.length >= this.l.perIpWrites) return `at most ${this.l.perIpWrites} transactions every ${this.l.perIpWindowMinutes} minutes from one address`;
    mine.push(t);
    this.hits.set(ip, mine);
    this.dayCount++;
    return undefined;
  }
}
