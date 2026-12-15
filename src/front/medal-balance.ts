// The session log determines ownership. Neither frame rate nor pile geometry
// may affect how much is available to refill credit.
export const TRAY_LIMIT = 140;
export const SCOOP = 96;
export class MedalBalance {
  boxed = 0;
  reconcile(total: number) {
    // Take from the tray first, then the box.
    this.boxed = Math.min(this.boxed, total);
    while (total - this.boxed >= TRAY_LIMIT) this.boxed += SCOOP;
    return total - this.boxed;
  }
}
