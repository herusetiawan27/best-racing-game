// touch.js — on-screen touch controls for AURORA DRIFT (phones & tablets).
// The overlay exists ONLY on touch-capable devices. Its buttons feed the
// exact same Input state the keyboard uses: holding a button puts its key
// code in input.down and releasing removes it, so the physics loop cannot
// tell a thumb from a keypress. The START button — and any tap on the
// canvas itself — feeds input.pressed with Enter / R, the same
// edge-triggered taps the title and finish screens already poll for.

const DRIVE_BUTTONS = [
  { code: "ArrowLeft", label: "◀", name: "Steer left", cls: "tc-left" },
  { code: "ArrowRight", label: "▶", name: "Steer right", cls: "tc-right" },
  { code: "ArrowUp", label: "▲", name: "Gas", cls: "tc-gas" },
  { code: "ArrowDown", label: "▼", name: "Brake / reverse", cls: "tc-brake" },
  { code: "Space", label: "DRIFT", name: "Handbrake drift", cls: "tc-drift" },
];

const STYLE = `
.aurora-touch { position: fixed; inset: 0; z-index: 10; pointer-events: none; }
.aurora-touch .tc-cluster { position: absolute; inset: 0; pointer-events: none; }
.aurora-touch button {
  pointer-events: auto; position: absolute; display: flex; align-items: center;
  justify-content: center; padding: 0; cursor: pointer;
  background: rgba(7, 11, 30, 0.45); color: #f2f7ff;
  border: 1.5px solid rgba(87, 247, 192, 0.55); border-radius: 20px;
  font-family: system-ui, sans-serif; font-weight: 700;
  user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
  touch-action: none;
}
.aurora-touch button.tc-active { background: rgba(255, 179, 71, 0.55); border-color: #ffb347; }
.aurora-touch .tc-left  { left: 18px;  bottom: 22px;  width: 76px; height: 76px; font-size: 30px; }
.aurora-touch .tc-right { left: 106px; bottom: 22px;  width: 76px; height: 76px; font-size: 30px; }
.aurora-touch .tc-gas   { right: 18px;  bottom: 104px; width: 88px; height: 88px; font-size: 34px; }
.aurora-touch .tc-brake { right: 118px; bottom: 104px; width: 76px; height: 76px; font-size: 28px; }
.aurora-touch .tc-drift { right: 118px; bottom: 192px; width: 68px; height: 68px; font-size: 14px; border-radius: 50%; }
.aurora-touch .tc-start {
  left: 50%; transform: translateX(-50%); bottom: 30px; padding: 16px 36px;
  font-size: 20px; border-radius: 999px;
  background: rgba(255, 179, 71, 0.88); color: #141021; border-color: #ffd28a;
}
@media (max-width: 620px) {
  .aurora-touch .tc-left  { left: 12px;  bottom: 16px;  width: 62px; height: 62px; font-size: 26px; }
  .aurora-touch .tc-right { left: 84px;  bottom: 16px;  width: 62px; height: 62px; font-size: 26px; }
  .aurora-touch .tc-gas   { right: 12px;  bottom: 92px;  width: 74px; height: 74px; font-size: 30px; }
  .aurora-touch .tc-brake { right: 94px;  bottom: 92px;  width: 62px; height: 62px; font-size: 24px; }
  .aurora-touch .tc-drift { right: 94px;  bottom: 162px; width: 58px; height: 58px; font-size: 12px; }
}
`;

export class TouchControls {
  // getState() must return the game's current state string ("title",
  // "countdown", "racing", "finished"). Pass disabled=true in shot mode so
  // the dossier screenshots never grow an overlay.
  constructor(input, canvas, getState, disabled = false) {
    this.input = input;
    this.canvas = canvas;
    this.getState = getState;
    this.state = null;
    this.root = null;
    this.cluster = null;
    this.startBtn = null;

    const touchCapable =
      "ontouchstart" in window ||
      (navigator.maxTouchPoints ?? 0) > 0 ||
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches);
    if (disabled || !touchCapable) return;

    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);

    this.root = document.createElement("div");
    this.root.className = "aurora-touch";

    this.cluster = document.createElement("div");
    this.cluster.className = "tc-cluster";
    for (const def of DRIVE_BUTTONS) this.cluster.appendChild(this.makeDriveButton(def));
    this.root.appendChild(this.cluster);

    this.startBtn = document.createElement("button");
    this.startBtn.type = "button";
    this.startBtn.className = "tc-start";
    this.startBtn.textContent = "▶ START RACE";
    this.startBtn.setAttribute("aria-label", "Start race");
    this.startBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      // Wake the audio engine exactly as a canvas tap would.
      this.canvas.dispatchEvent(new PointerEvent("pointerdown"));
      this.tapStart();
    });
    this.startBtn.addEventListener("contextmenu", (e) => e.preventDefault());
    this.root.appendChild(this.startBtn);

    document.body.appendChild(this.root);

    // Tapping the track itself also starts / restarts from the menus.
    this.canvas.style.touchAction = "none";
    this.canvas.addEventListener("pointerdown", () => this.tapStart());

    this.refresh();
  }

  makeDriveButton(def) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = def.cls;
    btn.textContent = def.label;
    btn.setAttribute("aria-label", def.name);
    let activePointer = null;
    const release = () => {
      if (activePointer === null) return;
      activePointer = null;
      this.input.down.delete(def.code);
      btn.classList.remove("tc-active");
    };
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      activePointer = e.pointerId;
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Older engines: pointerup still reaches the button in practice.
      }
      this.input.down.add(def.code);
      btn.classList.add("tc-active");
    });
    btn.addEventListener("pointerup", (e) => {
      if (e.pointerId === activePointer) release();
    });
    btn.addEventListener("pointercancel", (e) => {
      if (e.pointerId === activePointer) release();
    });
    btn.addEventListener("lostpointercapture", release);
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
    return btn;
  }

  // The menus poll input.pressed once per frame; feed them the same taps a
  // keyboard would produce (Enter on the title screen, R on the finish).
  tapStart() {
    const s = this.getState();
    if (s === "title") this.input.pressed.add("Enter");
    else if (s === "finished") this.input.pressed.add("KeyR");
  }

  // Called every frame from main.js; touches the DOM only on state changes.
  // Drive buttons show while racing, the START button shows on the menus.
  refresh() {
    if (!this.root) return;
    const s = this.getState();
    if (s === this.state) return;
    this.state = s;
    const driving = s === "countdown" || s === "racing";
    this.cluster.style.display = driving ? "block" : "none";
    const menu = s === "title" || s === "finished";
    this.startBtn.style.display = menu ? "flex" : "none";
    if (menu) {
      this.startBtn.textContent = s === "title" ? "▶ START RACE" : "↻ RACE AGAIN";
    }
  }
}
