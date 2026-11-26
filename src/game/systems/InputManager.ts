export interface InputFrame {
  rollHeld: boolean;
  rollJustPressed: boolean;
  rollJustReleased: boolean;
  cameraCycleJustPressed: boolean;
  cameraPresetJustPressed: number | null; // 1..4
  pauseJustPressed: boolean;
  muteJustPressed: boolean;
  toggleHudJustPressed: boolean;
  confirmJustPressed: boolean;
  cancelJustPressed: boolean;
  orbitX: number; // -1..1
  orbitY: number; // -1..1
  zoomAxis: number; // -1..1
  connectedGamepadName: string | null;
}

const DEADZONE = 0.16;

function applyDeadzone(val: number): number {
  if (Math.abs(val) < DEADZONE) return 0;
  const sign = Math.sign(val);
  return sign * ((Math.abs(val) - DEADZONE) / (1 - DEADZONE));
}

/**
 * Unified Keyboard + HTML5 Gamepad API input manager.
 * Separates continuous held state from edge-triggered justPressed / justReleased signals
 * and clears held keys on window blur so stuck inputs never happen.
 */
export class InputManager {
  private keysHeld = new Set<string>();
  private keysJustPressed = new Set<string>();
  private keysJustReleased = new Set<string>();

  private prevGamepadButtons: boolean[] = [];
  private connectedGamepadName: string | null = null;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;
  private readonly onGamepadConnectedBound: (e: GamepadEvent) => void;
  private readonly onGamepadDisconnectedBound: () => void;

  constructor() {
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onBlurBound = this.handleBlur.bind(this);
    this.onGamepadConnectedBound = this.handleGamepadConnected.bind(this);
    this.onGamepadDisconnectedBound = this.handleGamepadDisconnected.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('gamepadconnected', this.onGamepadConnectedBound);
    window.addEventListener('gamepaddisconnected', this.onGamepadDisconnectedBound);
  }

  private isTypingInInput(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.isTypingInInput(e.target)) return;
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    if (!this.keysHeld.has(e.code)) {
      this.keysJustPressed.add(e.code);
    }
    this.keysHeld.add(e.code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (this.keysHeld.has(e.code)) {
      this.keysHeld.delete(e.code);
      this.keysJustReleased.add(e.code);
    }
  }

  private handleBlur(): void {
    this.keysHeld.clear();
    this.keysJustPressed.clear();
    this.keysJustReleased.clear();
    this.prevGamepadButtons = [];
  }

  private handleGamepadConnected(e: GamepadEvent): void {
    this.connectedGamepadName = this.formatGamepadName(e.gamepad.id);
  }

  private handleGamepadDisconnected(): void {
    this.connectedGamepadName = null;
    this.prevGamepadButtons = [];
  }

  private formatGamepadName(raw: string): string {
    const cleaned = raw.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    if (cleaned.length > 26) return `${cleaned.slice(0, 24)}…`;
    return cleaned || 'Controller';
  }

  /**
   * Samples both keyboard and active HTML5 Gamepad state once per simulation tick.
   */
  public poll(): InputFrame {
    let gpRollHeld = false;
    let gpRollPressed = false;
    let gpRollReleased = false;
    let gpCamPressed = false;
    let gpPausePressed = false;
    let gpCancelPressed = false;
    let gpOrbitX = 0;
    let gpOrbitY = 0;
    let gpZoom = 0;

    const gamepads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let activePad: Gamepad | null = null;
    for (let i = 0; i < gamepads.length; i++) {
      if (gamepads[i] && gamepads[i]!.connected) {
        activePad = gamepads[i]!;
        break;
      }
    }

    if (activePad) {
      if (!this.connectedGamepadName) {
        this.connectedGamepadName = this.formatGamepadName(activePad.id);
      }
      const btn = (idx: number) => Boolean(activePad!.buttons[idx]?.pressed);
      const was = (idx: number) => Boolean(this.prevGamepadButtons[idx]);

      // Standard Gamepad Mapping:
      // 0 = A/Cross, 1 = B/Circle, 3 = Y/Triangle, 4 = LB, 5 = RB, 6 = LT, 7 = RT, 9 = Start
      gpRollHeld = btn(0);
      gpRollPressed = btn(0) && !was(0);
      gpRollReleased = !btn(0) && was(0);

      gpCancelPressed = btn(1) && !was(1);
      gpCamPressed = (btn(3) && !was(3)) || (btn(4) && !was(4)) || (btn(5) && !was(5));
      gpPausePressed = btn(9) && !was(9);

      const lx = applyDeadzone(activePad.axes[0] ?? 0);
      const ly = applyDeadzone(activePad.axes[1] ?? 0);
      const rx = applyDeadzone(activePad.axes[2] ?? 0);
      const ry = applyDeadzone(activePad.axes[3] ?? 0);
      gpOrbitX = Math.abs(rx) > Math.abs(lx) ? rx : lx;
      gpOrbitY = Math.abs(ry) > Math.abs(ly) ? ry : ly;

      const lt = activePad.buttons[6]?.value ?? 0;
      const rt = activePad.buttons[7]?.value ?? 0;
      gpZoom = (rt > 0.1 ? rt : 0) - (lt > 0.1 ? lt : 0);

      this.prevGamepadButtons = activePad.buttons.map((b) => b.pressed);
    } else {
      this.connectedGamepadName = null;
      this.prevGamepadButtons = [];
    }

    // Keyboard axes
    const kbLeft = this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft') ? -1 : 0;
    const kbRight = this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight') ? 1 : 0;
    const kbUp = this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp') ? -1 : 0;
    const kbDown = this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown') ? 1 : 0;
    const kbZoomIn = this.keysHeld.has('KeyE') ? 1 : 0;
    const kbZoomOut = this.keysHeld.has('KeyQ') ? -1 : 0;

    let cameraPresetJustPressed: number | null = null;
    if (this.keysJustPressed.has('Digit1')) cameraPresetJustPressed = 1;
    else if (this.keysJustPressed.has('Digit2')) cameraPresetJustPressed = 2;
    else if (this.keysJustPressed.has('Digit3')) cameraPresetJustPressed = 3;
    else if (this.keysJustPressed.has('Digit4')) cameraPresetJustPressed = 4;

    const kbRollHeld = this.keysHeld.has('Space') || this.keysHeld.has('Enter');
    const kbRollPressed = this.keysJustPressed.has('Space') || this.keysJustPressed.has('Enter');
    const kbRollReleased = this.keysJustReleased.has('Space') || this.keysJustReleased.has('Enter');

    const frame: InputFrame = {
      rollHeld: kbRollHeld || gpRollHeld,
      rollJustPressed: kbRollPressed || gpRollPressed,
      rollJustReleased: kbRollReleased || gpRollReleased,
      cameraCycleJustPressed: this.keysJustPressed.has('KeyC') || gpCamPressed,
      cameraPresetJustPressed,
      pauseJustPressed: this.keysJustPressed.has('Escape') || gpPausePressed,
      muteJustPressed: this.keysJustPressed.has('KeyM'),
      toggleHudJustPressed: this.keysJustPressed.has('KeyH'),
      confirmJustPressed: kbRollPressed || gpRollPressed,
      cancelJustPressed: this.keysJustPressed.has('Escape') || gpCancelPressed,
      orbitX: Math.max(-1, Math.min(1, kbLeft + kbRight + gpOrbitX)),
      orbitY: Math.max(-1, Math.min(1, kbUp + kbDown + gpOrbitY)),
      zoomAxis: Math.max(-1, Math.min(1, kbZoomIn + kbZoomOut + gpZoom)),
      connectedGamepadName: this.connectedGamepadName,
    };

    this.keysJustPressed.clear();
    this.keysJustReleased.clear();
    return frame;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    window.removeEventListener('gamepadconnected', this.onGamepadConnectedBound);
    window.removeEventListener('gamepaddisconnected', this.onGamepadDisconnectedBound);
  }
}
