/** Slower than this and the picture steps down a level. */
const SLOW = 1 / 42;
/** Where the browser itself holds frames to about 30 a second (Low Power Mode does), only this counts as slow. */
const SLOW_WHEN_CAPPED = 1 / 26;
/** Seconds of slow frames before anything changes. */
const PATIENCE = 1.6;

/**
 * Adaptive quality: when frames run long for a while, drop one level at a time. It never steps
 * back up, so the picture doesn't flicker between levels, with one exception: if a step made no
 * difference and frames are arriving at a steady 30, the browser is pacing them, not the drawing,
 * and the step is taken back.
 */
export class Governor {
  private avg = 1 / 60;
  private slowT = 0;
  private frames = 0;
  private limit = SLOW;
  /** The mean frame time that forced the last step. */
  private before = 0;

  constructor(
    public level: number,
    private readonly last: number,
  ) {}

  /** Feeds in one frame's real time; true when the level has changed. */
  frame(raw: number): boolean {
    if (raw <= 0 || raw > 0.25) return false;
    this.avg += (raw - this.avg) * 0.05;
    if (this.avg <= this.limit) {
      this.slowT = 0;
      this.frames = 0;
      return false;
    }
    this.slowT += raw;
    this.frames++;
    if (this.slowT < PATIENCE) return false;
    const mean = this.slowT / this.frames;
    this.slowT = 0;
    this.frames = 0;
    this.avg = 1 / 60;
    if (this.before && mean > this.before * 0.93 && mean < 1 / 28) {
      this.level--;
      this.limit = SLOW_WHEN_CAPPED;
      this.before = 0;
      return true;
    }
    if (this.level >= this.last) return false;
    this.before = mean;
    this.level++;
    return true;
  }
}
