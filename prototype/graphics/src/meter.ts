// Frame-time statistics: a rolling window for the on-screen readout and a summary for the benchmark.
export class FrameMeter {
  private buf: number[] = [];

  add(ms: number) {
    this.buf.push(ms);
    if (this.buf.length > 120) this.buf.shift();
  }

  recent() {
    const s = [...this.buf].sort((a, b) => a - b);
    const avg = s.reduce((a, b) => a + b, 0) / Math.max(s.length, 1);
    return { avg, p95: s[Math.floor(s.length * 0.95)] ?? avg };
  }

  static summary(samples: number[]) {
    const s = [...samples].sort((a, b) => a - b);
    const q = (p: number) => Number((s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0).toFixed(2));
    const avg = s.reduce((a, b) => a + b, 0) / Math.max(s.length, 1);
    return { frames: s.length, avg: Number(avg.toFixed(2)), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) };
  }
}
