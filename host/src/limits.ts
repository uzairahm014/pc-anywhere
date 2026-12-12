/**
 * A small sliding window. It answers two things: may this caller go on, and if not, how many seconds
 * must pass first. The counts live only in memory, so a restart clears them.
 */
export type LimitAnswer = { allowed: boolean; waitSeconds: number }

export class Window {
  private readonly hits = new Map<string, number[]>()

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  take(key: string): LimitAnswer {
    const at = Date.now()
    const list = (this.hits.get(key) ?? []).filter((time) => at - time < this.windowMs)
    if (list.length >= this.max) {
      // The oldest hit decides when a place comes free.
      const waitSeconds = Math.max(1, Math.ceil((this.windowMs - (at - list[0])) / 1000))
      this.hits.set(key, list)
      return { allowed: false, waitSeconds }
    }
    list.push(at)
    this.hits.set(key, list)
    if (this.hits.size > 400) this.prune(at)
    return { allowed: true, waitSeconds: 0 }
  }

  /** What the caller has used in the window, without taking a place. */
  used(key: string): number {
    const at = Date.now()
    return (this.hits.get(key) ?? []).filter((time) => at - time < this.windowMs).length
  }

  private prune(at: number): void {
    for (const [key, list] of this.hits) {
      if (list.every((time) => at - time >= this.windowMs)) this.hits.delete(key)
    }
  }
}
