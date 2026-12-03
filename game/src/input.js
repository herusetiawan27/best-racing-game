// input.js — keyboard state for AURORA DRIFT.
// Tracks held keys for driving plus edge-triggered "pressed" events for
// Enter / R / P / M so menus and toggles fire exactly once per tap.

const GAME_KEYS = new Set([
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "KeyW", "KeyA", "KeyS", "KeyD",
  "Space", "Enter", "KeyR", "KeyP", "KeyM",
]);

export class Input {
  constructor(target = window) {
    this.down = new Set();
    this.pressed = new Set();
    target.addEventListener("keydown", (e) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    target.addEventListener("keyup", (e) => {
      this.down.delete(e.code);
    });
    target.addEventListener("blur", () => {
      this.down.clear();
    });
  }

  held(...codes) {
    return codes.some((c) => this.down.has(c));
  }

  // Consume an edge-triggered press (true only on the frame it was tapped).
  tap(code) {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  // Call once at the end of each frame so stale taps do not leak across frames.
  endFrame() {
    this.pressed.clear();
  }

  get throttle() { return this.held("ArrowUp", "KeyW") ? 1 : 0; }
  get brake() { return this.held("ArrowDown", "KeyS") ? 1 : 0; }
  get steer() {
    let s = 0;
    if (this.held("ArrowLeft", "KeyA")) s -= 1;
    if (this.held("ArrowRight", "KeyD")) s += 1;
    return s;
  }
  get handbrake() { return this.held("Space"); }
}
