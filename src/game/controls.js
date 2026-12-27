/**
 * First-class Twin-Stick Controls (Keyboard/Mouse + Full W3C Standard Gamepad) + Smooth Camera Rotation:
 *  - Left Stick / WASD: camera-relative movement (Up always moves away from camera!)
 *  - Right Stick / Arrow Keys / Mouse: 360° aiming & potion throwing (Lob & Bouncing modes)
 *  - Middle Mouse Click (without scrolling or dragging): throw selected potion in Bouncing Mode
 *  - Gamepad Throwing: RT/R2 active throw mode (holdable in Lob), LT/L2 quick-throw alternate mode, B/○ toggle Lob↔Bounce
 *  - Camera Rotation: Q/E, Right Drag (or Middle Drag), Gamepad LB/RB; R / R3 resets to 45° default
 *  - Dash: Space / Shift / Gamepad A (✕)
 *  - Interact (Chest / Alchemy Station / Special Chamber / Trap): F / LMB (hovering) / Gamepad X (□)
 *  - Potion Switch: 1/2/3/4, Mouse Wheel, Tab, Gamepad D-Pad ◀/▶ or Y (△)
 *  - Drink Carried Heal Elixir: 5 / Gamepad D-Pad ▲
 *  - Use Trap Ward Kit: 6 / Gamepad D-Pad ▼
 *  - Toggle Minimap: M / Gamepad L3
 *  - Pause Toggle: Escape / P / Gamepad Menu (Start)
 *  - Field Guide / Help Toggle: H / Gamepad View (Back)
 */
export class TwinStickControls {
  constructor(domElement) {
    this.dom = domElement;
    this.keys = new Set();
    this.mouseNDC = { x: 0, y: 0, active: false };
    this.mouseDownL = false;
    this._leftClickPending = false;
    this._suppressMouseHold = false;
    this.draggingCam = false;
    this._draggingCamR = false;
    this._draggingCamM = false;
    this._rightDown = false;
    this._rightDragged = false;
    this._rightStartX = 0;
    this._rightStartY = 0;
    this._middleDown = false;
    this._middleScrolled = false;
    this._middleDragged = false;
    this._middleStartX = 0;
    this._middleStartY = 0;
    this._lastMouseX = null;
    this._lastMouseY = null;
    this._lastMouseMoveEvent = null;
    this.bounceFirePressed = false;
    this.lastDragX = 0;
    this.lastDragY = 0;

    this.defaultYaw = Math.PI * 0.25; // Classic 45° 3/4 isometric diorama view
    this.cameraYaw = this.defaultYaw;
    this.targetYaw = this.defaultYaw;
    this.cameraPitch = 0.84; // ~48° tabletop diorama elevation
    this.targetPitch = 0.84;
    this.zoomDist = 17.5;
    this.autoTurnCamera = false;
    this.autoTurnSpeed = 0.65;
    this._manualCamCooldown = 0;

    // Input mode & gamepad state
    this.inputMode = 'kbm'; // 'kbm' | 'gamepad'
    this.gamepadConnected = false;
    this.gamepadName = '';
    this._activeGamepadIndex = null;
    this._prevButtons = [];

    // Throw mode & stick aiming state
    this.selectedPotion = 'ember';
    this.throwMode = 'lob'; // 'lob' | 'bounce'
    this.stickAutoThrow = false;
    this._lastAimDirX = 0;
    this._lastAimDirZ = 1;
    this._lastAimDistFrac = 0.58;
    this._stickAimHoldTimer = 0;
    this._gpLobHeld = false;
    this._gpLobOnce = false;

    // Gamepad UI navigation repeat state
    this._uiNavDir = null;
    this._uiNavRepeatTimer = 0;

    this.dashRequested = false;
    this.interactRequested = false;
    this.firePressed = false;
    this.uiBlocked = false;

    this.onPotionChange = null;
    this.onInteract = null;
    this.onHealUse = null;
    this.onWardUse = null;
    this.onPauseToggle = null;
    this.onHelpToggle = null;
    this.onMinimapToggle = null;
    this.onInputModeChange = null;
    this.onThrowModeChange = null;
    this.onUiNav = null;

    this._bindEvents();
  }

  isGamepadMode() {
    return this.inputMode === 'gamepad';
  }

  setInputMode(mode) {
    const next = mode === 'gamepad' ? 'gamepad' : 'kbm';
    if (this.inputMode === next) return;
    this.inputMode = next;
    if (next === 'gamepad') {
      this.mouseNDC.active = false;
      this.mouseDownL = false;
      this._leftClickPending = false;
      this._gpLobHeld = false;
    } else if (this._lastMouseX !== null && this._lastMouseY !== null) {
      this._updateMouseNDC({ clientX: this._lastMouseX, clientY: this._lastMouseY });
    }
    this.onInputModeChange?.(this.inputMode, this.gamepadConnected, this.gamepadName);
  }

  setThrowMode(mode) {
    const next = mode === 'bounce' ? 'bounce' : 'lob';
    if (this.throwMode === next) return;
    this.throwMode = next;
    this._gpLobHeld = false;
    this.onThrowModeChange?.(this.throwMode);
  }

  toggleThrowMode() {
    this.setThrowMode(this.throwMode === 'bounce' ? 'lob' : 'bounce');
  }

  setStickAutoThrow(flag) {
    this.stickAutoThrow = Boolean(flag);
  }

  resetCamera() {
    const deltaFromDefault = Math.atan2(
      Math.sin(this.cameraYaw - this.defaultYaw),
      Math.cos(this.cameraYaw - this.defaultYaw),
    );
    this.cameraYaw = this.defaultYaw + deltaFromDefault;
    this.targetYaw = this.defaultYaw;
    this.targetPitch = 0.84;
    this._manualCamCooldown = 0.6;
  }

  clearInputs() {
    this.keys.clear();
    this.mouseDownL = false;
    this._leftClickPending = false;
    this._suppressMouseHold = false;
    this.draggingCam = false;
    this._draggingCamR = false;
    this._draggingCamM = false;
    this._rightDown = false;
    this._rightDragged = false;
    this._middleDown = false;
    this._middleScrolled = false;
    this._middleDragged = false;
    this.bounceFirePressed = false;
    this.dashRequested = false;
    this.interactRequested = false;
    this.firePressed = false;
    this._gpLobHeld = false;
    this._gpLobOnce = false;
    this._uiNavDir = null;
    this._uiNavRepeatTimer = 0;
  }

  setUiBlocked(flag) {
    const blocked = Boolean(flag);
    if (blocked && !this.uiBlocked) {
      this.clearInputs();
    }
    this.uiBlocked = blocked;
  }

  setAutoTurnCamera(flag) {
    this.autoTurnCamera = Boolean(flag);
  }

  setAutoTurnSpeed(radPerSec) {
    const parsed = Number(radPerSec);
    this.autoTurnSpeed = Number.isFinite(parsed)
      ? Math.max(0.15, Math.min(2.0, parsed))
      : 0.65;
  }

  _isTypingInField(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  }

  _updateMouseNDC(e) {
    const rect = this.dom.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.mouseNDC.active = true;
    }
  }

  _syncConnectedPadsFromEvent(disconnectedIndex = null) {
    const pads = (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function')
      ? (navigator.getGamepads() || [])
      : [];
    const connected = [];
    for (const p of pads) {
      if (p && p.connected && p.index !== disconnectedIndex) connected.push(p);
    }
    if (connected.length > 0) {
      const keep = connected.find((p) => p.index === this._activeGamepadIndex) || connected[0];
      this.gamepadConnected = true;
      this.gamepadName = keep.id || 'Controller';
      this._activeGamepadIndex = keep.index;
      this.onInputModeChange?.(this.inputMode, this.gamepadConnected, this.gamepadName);
    } else {
      this.gamepadConnected = false;
      this.gamepadName = '';
      this._activeGamepadIndex = null;
      this._prevButtons = [];
      this._gpLobHeld = false;
      this._gpLobOnce = false;
      if (this.inputMode === 'gamepad') {
        this.setInputMode('kbm');
      } else {
        this.onInputModeChange?.(this.inputMode, false, '');
      }
    }
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      const typing = this._isTypingInField(e.target);

      if (!typing) {
        this.setInputMode('kbm');
      }

      // Pause & Help toggles work even when UI is blocked (unless typing in an input field)
      if (!typing && !e.repeat) {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          this.onPauseToggle?.();
          return;
        }
        if (e.code === 'KeyH') {
          this.onHelpToggle?.();
          return;
        }
      }

      if (typing || this.uiBlocked) return;

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.dashRequested = true;
      }
      if (e.code === 'KeyF' && !e.repeat) {
        this.interactRequested = true;
      }
      if (e.code === 'Digit1') this.setPotion('ember');
      if (e.code === 'Digit2') this.setPotion('cluster');
      if (e.code === 'Digit3') this.setPotion('breach');
      if (e.code === 'Digit4') this.setPotion('gas');
      if (e.code === 'Digit5' && !e.repeat) {
        this.onHealUse?.();
      }
      if (e.code === 'Digit6' && !e.repeat) {
        this.onWardUse?.();
      }
      if (e.code === 'Tab') this.cyclePotion(1);
      if (e.code === 'KeyB' && !e.repeat) {
        this.toggleThrowMode();
      }
      if (e.code === 'KeyR') {
        this.resetCamera();
      }
      if (this.onInteract) this.onInteract();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    const handleMouseMove = (e) => {
      if (!e || e === this._lastMouseMoveEvent) return;
      this._lastMouseMoveEvent = e;

      const hasLast = this._lastMouseX !== null && this._lastMouseY !== null;
      const moveDist = hasLast ? Math.hypot(e.clientX - this._lastMouseX, e.clientY - this._lastMouseY) : Infinity;

      if (this.inputMode === 'gamepad') {
        if (moveDist > 10) {
          this._lastMouseX = e.clientX;
          this._lastMouseY = e.clientY;
          this.setInputMode('kbm');
          this._updateMouseNDC(e);
        } else {
          return;
        }
      } else {
        this._lastMouseX = e.clientX;
        this._lastMouseY = e.clientY;
        this._updateMouseNDC(e);
      }

      if (this._rightDown && !this._rightDragged && !this.uiBlocked) {
        if (Math.hypot(e.clientX - this._rightStartX, e.clientY - this._rightStartY) > 6) {
          this._rightDragged = true;
          this._draggingCamR = true;
          this.draggingCam = true;
          this.lastDragX = e.clientX;
          this.lastDragY = e.clientY;
        }
      }
      if (this._middleDown && !this._middleDragged && !this.uiBlocked) {
        if (Math.hypot(e.clientX - this._middleStartX, e.clientY - this._middleStartY) > 6) {
          this._middleDragged = true;
          this._draggingCamM = true;
          this.draggingCam = true;
          this.lastDragX = e.clientX;
          this.lastDragY = e.clientY;
        }
      }
      if (this.draggingCam && !this.uiBlocked) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.targetYaw -= dx * 0.0085;
        this.targetPitch = Math.max(0.55, Math.min(1.18, this.targetPitch + dy * 0.005));
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this._manualCamCooldown = 0.45;
      }
    };

    this.dom.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mousemove', handleMouseMove);

    window.addEventListener('mousedown', (e) => {
      if (Number.isFinite(e?.clientX) && Number.isFinite(e?.clientY)) {
        this.setInputMode('kbm');
        this._lastMouseX = e.clientX;
        this._lastMouseY = e.clientY;
        this._updateMouseNDC(e);
      }
    });

    window.addEventListener('resize', () => {
      if (this.mouseNDC.active && this._lastMouseX !== null && this._lastMouseY !== null) {
        this._updateMouseNDC({ clientX: this._lastMouseX, clientY: this._lastMouseY });
      }
    });

    this.dom.addEventListener('mousedown', (e) => {
      this.setInputMode('kbm');
      this._lastMouseX = e.clientX;
      this._lastMouseY = e.clientY;
      if (this.uiBlocked) return;
      if (this.onInteract) this.onInteract();
      this._updateMouseNDC(e);
      if (e.button === 0) {
        this.mouseDownL = true;
        this.firePressed = true;
        this._leftClickPending = true;
        this._suppressMouseHold = false;
      } else if (e.button === 2) {
        e.preventDefault();
        this._rightDown = true;
        this._rightDragged = false;
        this._rightStartX = e.clientX;
        this._rightStartY = e.clientY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
      } else if (e.button === 1) {
        e.preventDefault();
        this._middleDown = true;
        this._middleScrolled = false;
        this._middleDragged = false;
        this._middleStartX = e.clientX;
        this._middleStartY = e.clientY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseDownL = false;
        this._suppressMouseHold = false;
      }
      if (e.button === 2) {
        if (this._rightDown && !this._rightDragged && !this.uiBlocked) {
          this.toggleThrowMode();
        }
        this._rightDown = false;
        this._rightDragged = false;
        this._draggingCamR = false;
        this.draggingCam = this._draggingCamR || this._draggingCamM;
      }
      if (e.button === 1) {
        if (this._middleDown && !this._middleScrolled && !this._middleDragged && !this.uiBlocked) {
          this.bounceFirePressed = true;
        }
        this._middleDown = false;
        this._middleScrolled = false;
        this._middleDragged = false;
        this._draggingCamM = false;
        this.draggingCam = this._draggingCamR || this._draggingCamM;
      }
    });

    this.dom.addEventListener('auxclick', (e) => {
      if (e.button === 1) e.preventDefault();
    });

    this.dom.addEventListener('contextmenu', (e) => e.preventDefault());

    this.dom.addEventListener('wheel', (e) => {
      this.setInputMode('kbm');
      if (this.uiBlocked) return;
      if (this._middleDown && (Math.abs(e.deltaY) > 0 || Math.abs(e.deltaX) > 0)) {
        this._middleScrolled = true;
      }
      if (Math.abs(e.deltaY) > 4) {
        this.cyclePotion(e.deltaY > 0 ? 1 : -1);
      }
    }, { passive: true });

    window.addEventListener('gamepadconnected', (e) => {
      const gp = e?.gamepad;
      if (gp) {
        this.gamepadConnected = true;
        this.gamepadName = gp.id || 'Controller';
        if (this._activeGamepadIndex === null) {
          this._activeGamepadIndex = gp.index;
        }
        this.onInputModeChange?.(this.inputMode, this.gamepadConnected, this.gamepadName);
      } else {
        this._syncConnectedPadsFromEvent(null);
      }
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      const gp = e?.gamepad;
      this._syncConnectedPadsFromEvent(gp ? gp.index : null);
    });

    window.addEventListener('blur', () => this.clearInputs());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearInputs();
    });
  }

  setPotion(id) {
    if (this.selectedPotion === id) return;
    this.selectedPotion = id;
    if (this.onPotionChange) this.onPotionChange(id);
  }

  cyclePotion(dir) {
    const order = ['ember', 'cluster', 'breach', 'gas'];
    const idx = order.indexOf(this.selectedPotion);
    this.setPotion(order[(idx + dir + order.length) % order.length]);
  }

  rotateYaw(deltaRad) {
    this.targetYaw += deltaRad;
  }

  _isBtnPressed(gp, idx) {
    const b = gp?.buttons?.[idx];
    if (!b) return false;
    const val = Number.isFinite(b.value) ? b.value : 0;
    if (idx === 6 || idx === 7) {
      return Boolean(b.pressed || val > 0.35);
    }
    return Boolean(b.pressed || val > 0.5);
  }

  _hasActiveInput(gp) {
    if (!gp) return false;
    const btns = gp.buttons || [];
    for (let i = 0; i < Math.min(18, btns.length); i++) {
      if (this._isBtnPressed(gp, i)) return true;
    }
    const axes = gp.axes || [];
    for (let i = 0; i < Math.min(4, axes.length); i++) {
      if (Number.isFinite(axes[i]) && Math.abs(axes[i]) > 0.22) return true;
    }
    return false;
  }

  _getGamepad() {
    const pads = (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function')
      ? (navigator.getGamepads() || [])
      : [];
    const connected = [];
    for (const p of pads) {
      if (p && p.connected) connected.push(p);
    }

    if (connected.length === 0) {
      if (this.gamepadConnected) {
        this.gamepadConnected = false;
        this.gamepadName = '';
        this._activeGamepadIndex = null;
        if (this.inputMode === 'gamepad') {
          this.setInputMode('kbm');
        } else {
          this.onInputModeChange?.(this.inputMode, false, '');
        }
      }
      return null;
    }

    let chosen = connected.find((p) => this._hasActiveInput(p)) || null;
    if (chosen) {
      this._activeGamepadIndex = chosen.index;
    } else if (this._activeGamepadIndex !== null) {
      chosen = connected.find((p) => p.index === this._activeGamepadIndex) || null;
    }
    if (!chosen) {
      chosen = connected.find((p) => p.mapping === 'standard' && (p.buttons?.length || 0) >= 12 && (p.axes?.length || 0) >= 4) || null;
    }
    if (!chosen) {
      chosen = connected.find((p) => (p.buttons?.length || 0) >= 4) || null;
    }

    const nextName = chosen ? (chosen.id || 'Controller') : '';
    const changedConn = Boolean(chosen) !== this.gamepadConnected || (chosen && nextName !== this.gamepadName);
    this.gamepadConnected = Boolean(chosen);
    this.gamepadName = nextName;
    if (chosen) this._activeGamepadIndex = chosen.index;
    if (changedConn) {
      this.onInputModeChange?.(this.inputMode, this.gamepadConnected, this.gamepadName);
    }
    return chosen;
  }

  _pollGamepad(dt) {
    const gp = this._getGamepad();
    if (!gp) {
      this._prevButtons = [];
      this._gpLobHeld = false;
      this._gpLobOnce = false;
      this._uiNavDir = null;
      this._uiNavRepeatTimer = 0;
      return;
    }

    const curr = Array.from({ length: 18 }, (_, i) => this._isBtnPressed(gp, i));
    const just = (i) => curr[i] && !this._prevButtons[i];

    const lx = Number.isFinite(gp.axes?.[0]) ? gp.axes[0] : 0;
    const ly = Number.isFinite(gp.axes?.[1]) ? gp.axes[1] : 0;
    const rx = Number.isFinite(gp.axes?.[2]) ? gp.axes[2] : 0;
    const ry = Number.isFinite(gp.axes?.[3]) ? gp.axes[3] : 0;

    const anyBtn = curr.some(Boolean);
    const anyStick = Math.hypot(lx, ly) > 0.20 || Math.hypot(rx, ry) > 0.20;
    if (anyBtn || anyStick) {
      this.setInputMode('gamepad');
      this.onInteract?.();
    }

    // Global buttons (active even when uiBlocked / paused)
    if (just(9)) {
      this.onPauseToggle?.();
    }
    if (just(8)) {
      this.onHelpToggle?.();
    }

    if (this.uiBlocked) {
      this._gpLobHeld = false;
      this._gpLobOnce = false;

      let navDir = null;
      const dpadDirs = [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']];
      for (const [btnIdx, dir] of dpadDirs) {
        if (just(btnIdx)) {
          navDir = dir;
          break;
        }
      }
      if (!navDir && this._uiNavDir) {
        const heldMatch = dpadDirs.find(([, dir]) => dir === this._uiNavDir);
        if (heldMatch && curr[heldMatch[0]]) {
          navDir = this._uiNavDir;
        }
      }
      if (!navDir) {
        for (const [btnIdx, dir] of dpadDirs) {
          if (curr[btnIdx]) {
            navDir = dir;
            break;
          }
        }
      }
      if (!navDir && (Math.abs(lx) > 0.52 || Math.abs(ly) > 0.52)) {
        if (Math.abs(lx) >= Math.abs(ly)) {
          navDir = lx > 0 ? 'right' : 'left';
        } else {
          navDir = ly > 0 ? 'down' : 'up';
        }
      }

      if (navDir) {
        if (navDir !== this._uiNavDir) {
          this._uiNavDir = navDir;
          this._uiNavRepeatTimer = 0.32;
          this.onUiNav?.({ type: navDir });
        } else {
          this._uiNavRepeatTimer -= dt;
          if (this._uiNavRepeatTimer <= 0) {
            this._uiNavRepeatTimer = 0.14;
            this.onUiNav?.({ type: navDir });
          }
        }
      } else {
        this._uiNavDir = null;
        this._uiNavRepeatTimer = 0;
      }

      if (just(0)) this.onUiNav?.({ type: 'confirm' });
      if (just(1)) this.onUiNav?.({ type: 'back' });
      if (just(2)) this.onUiNav?.({ type: 'alt' });
      if (just(4)) this.onUiNav?.({ type: 'tabPrev' });
      if (just(5)) this.onUiNav?.({ type: 'tabNext' });
      if (Math.abs(ry) > 0.22) this.onUiNav?.({ type: 'scroll', y: ry, dt });
    } else {
      this._uiNavDir = null;
      this._uiNavRepeatTimer = 0;

      const rotSpeed = 1.95;
      if (curr[4]) {
        this.targetYaw += rotSpeed * dt;
        this._manualCamCooldown = 0.45;
      }
      if (curr[5]) {
        this.targetYaw -= rotSpeed * dt;
        this._manualCamCooldown = 0.45;
      }

      if (just(11)) this.resetCamera();
      if (just(10)) this.onMinimapToggle?.();
      if (just(0)) this.dashRequested = true;
      if (just(2)) this.interactRequested = true;
      if (just(3)) this.cyclePotion(1);
      if (just(1)) this.toggleThrowMode();
      if (just(14)) this.cyclePotion(-1);
      if (just(15)) this.cyclePotion(1);
      if (just(12)) this.onHealUse?.();
      if (just(13)) this.onWardUse?.();

      if (this.throwMode === 'lob') {
        this._gpLobHeld = curr[7];
        if (just(6)) this.bounceFirePressed = true;
      } else {
        this._gpLobHeld = false;
        if (just(7)) this.bounceFirePressed = true;
        if (just(6)) this._gpLobOnce = true;
      }
    }

    this._prevButtons = curr;
  }

  update(dt) {
    this._manualCamCooldown = Math.max(0, this._manualCamCooldown - dt);
    this._stickAimHoldTimer = Math.max(0, this._stickAimHoldTimer - dt);

    // Poll gamepad regardless of uiBlocked so Start/Back/UI navigation always respond
    this._pollGamepad(dt);

    if (!this.uiBlocked) {
      // Keyboard camera rotation (Q / E)
      const rotSpeed = 1.95;
      if (this.keys.has('KeyQ')) {
        this.targetYaw += rotSpeed * dt;
        this._manualCamCooldown = 0.45;
      }
      if (this.keys.has('KeyE')) {
        this.targetYaw -= rotSpeed * dt;
        this._manualCamCooldown = 0.45;
      }

      if (this.draggingCam) {
        this._manualCamCooldown = 0.45;
      }
    }

    // Smooth camera damping (always active so camera eases cleanly even during intro/pause)
    const k = 1 - Math.exp(-12 * dt);
    this.cameraYaw += (this.targetYaw - this.cameraYaw) * k;
    this.cameraPitch += (this.targetPitch - this.cameraPitch) * k;
  }

  /**
   * Gently turns the camera yaw toward the player's world-space walking direction.
   * Uses sin(diff) so moving straight forward (0) or backward (±π, kiting) produces no jitter.
   */
  applyWalkCameraTurn(moveX, moveZ, dt) {
    if (!this.autoTurnCamera || this.uiBlocked || this.draggingCam || this._manualCamCooldown > 0 || dt <= 0) {
      return;
    }
    const mag = Math.hypot(moveX, moveZ);
    if (mag < 0.05) return;
    const dx = moveX / mag;
    const dz = moveZ / mag;
    const desiredYaw = Math.atan2(-dx, -dz);
    const diff = Math.atan2(
      Math.sin(desiredYaw - this.targetYaw),
      Math.cos(desiredYaw - this.targetYaw),
    );
    this.targetYaw += Math.sin(diff) * this.autoTurnSpeed * dt;
  }

  /**
   * Returns camera-relative movement vector in world XZ plane (length 0..1).
   */
  getMoveVector() {
    if (this.uiBlocked) return { x: 0, z: 0 };

    let sx = 0; // screen right
    let sz = 0; // screen down
    if (this.keys.has('KeyW')) sz -= 1;
    if (this.keys.has('KeyS')) sz += 1;
    if (this.keys.has('KeyA')) sx -= 1;
    if (this.keys.has('KeyD')) sx += 1;

    const gp = this._getGamepad();
    if (gp) {
      const gx = Number.isFinite(gp.axes?.[0]) ? gp.axes[0] : 0;
      const gy = Number.isFinite(gp.axes?.[1]) ? gp.axes[1] : 0;
      const rawMag = Math.hypot(gx, gy);
      const deadzone = 0.16;
      if (rawMag > deadzone) {
        const normMag = Math.min(1, (rawMag - deadzone) / (1 - deadzone));
        sx += (gx / rawMag) * normMag;
        sz += (gy / rawMag) * normMag;
      }
    }

    const len = Math.hypot(sx, sz);
    if (len < 0.01) return { x: 0, z: 0 };
    if (len > 1) {
      sx /= len;
      sz /= len;
    }

    // Rotate screen-space input by cameraYaw so W/Up ALWAYS moves away from the camera
    const fwdX = -Math.sin(this.cameraYaw);
    const fwdZ = -Math.cos(this.cameraYaw);
    const rgtX = Math.cos(this.cameraYaw);
    const rgtZ = -Math.sin(this.cameraYaw);
    return {
      x: rgtX * sx + fwdX * (-sz),
      z: rgtZ * sx + fwdZ * (-sz),
    };
  }

  /**
   * Returns Right-Stick twin-stick aim vector in world XZ plane (if using Arrow keys or Gamepad).
   * Returns null if player is using mouse aim or UI is blocked.
   */
  getStickAim(maxRange = 9.5) {
    if (this.uiBlocked) return null;

    let rx = 0;
    let ry = 0;
    if (this.keys.has('ArrowLeft')) rx -= 1;
    if (this.keys.has('ArrowRight')) rx += 1;
    if (this.keys.has('ArrowUp')) ry -= 1;
    if (this.keys.has('ArrowDown')) ry += 1;

    const arrowMag = Math.hypot(rx, ry);
    if (arrowMag > 0.1) {
      rx /= arrowMag;
      ry /= arrowMag;
      const fwdX = -Math.sin(this.cameraYaw);
      const fwdZ = -Math.cos(this.cameraYaw);
      const rgtX = Math.cos(this.cameraYaw);
      const rgtZ = -Math.sin(this.cameraYaw);
      const dirX = rgtX * rx + fwdX * (-ry);
      const dirZ = rgtZ * rx + fwdZ * (-ry);
      this._lastAimDirX = dirX;
      this._lastAimDirZ = dirZ;
      return {
        dirX,
        dirZ,
        dist: Math.min(maxRange, 7.0),
        wantsThrow: true,
        wantsBounce: false,
        mode: 'lob',
      };
    }

    const gp = this._getGamepad();
    if (!gp) return null;

    const gx = Number.isFinite(gp.axes?.[2]) ? gp.axes[2] : 0;
    const gy = Number.isFinite(gp.axes?.[3]) ? gp.axes[3] : 0;
    const rawMag = Math.hypot(gx, gy);
    const deadzone = 0.18;
    const activateDeadzone = 0.20;
    const rtPressed = this._isBtnPressed(gp, 7);
    const ltPressed = this._isBtnPressed(gp, 6);

    if (this.inputMode === 'gamepad' || rawMag > activateDeadzone || rtPressed || ltPressed) {
      if (rawMag > deadzone) {
        const normMag = Math.min(1, (rawMag - deadzone) / (1 - deadzone));
        const ux = gx / rawMag;
        const uy = gy / rawMag;
        const fwdX = -Math.sin(this.cameraYaw);
        const fwdZ = -Math.cos(this.cameraYaw);
        const rgtX = Math.cos(this.cameraYaw);
        const rgtZ = -Math.sin(this.cameraYaw);
        this._lastAimDirX = rgtX * ux + fwdX * (-uy);
        this._lastAimDirZ = rgtZ * ux + fwdZ * (-uy);
        this._lastAimDistFrac = normMag;
        this._stickAimHoldTimer = 0.6;
      } else if (this._stickAimHoldTimer <= 0) {
        const mv = this.getMoveVector();
        const mLen = Math.hypot(mv.x, mv.z);
        if (mLen > 0.18) {
          this._lastAimDirX = mv.x / mLen;
          this._lastAimDirZ = mv.z / mLen;
        }
      }

      const effFrac = rawMag > deadzone ? this._lastAimDistFrac : Math.max(0.45, this._lastAimDistFrac);
      const dist = 2.0 + effFrac * Math.max(1.0, maxRange - 2.0);
      const autoFire = this.stickAutoThrow && rawMag > 0.70;
      const rtHeld = this._gpLobHeld || (this.throwMode === 'lob' && rtPressed);
      const wantsLob = this._gpLobOnce || rtHeld || (autoFire && this.throwMode === 'lob');
      const wantsBounce = autoFire && this.throwMode === 'bounce';
      this._gpLobOnce = false;

      return {
        dirX: this._lastAimDirX,
        dirZ: this._lastAimDirZ,
        dist,
        wantsThrow: wantsLob,
        wantsBounce,
        mode: this.throwMode,
      };
    }

    return null;
  }

  consumeDash() {
    if (this.uiBlocked) {
      this.dashRequested = false;
      return false;
    }
    const v = this.dashRequested;
    this.dashRequested = false;
    return v;
  }

  consumeInteract() {
    if (this.uiBlocked) {
      this.interactRequested = false;
      return false;
    }
    const v = this.interactRequested;
    this.interactRequested = false;
    return v;
  }

  wantsMouseFire() {
    if (this.uiBlocked || this._suppressMouseHold) {
      this.firePressed = false;
      return false;
    }
    const v = this.mouseDownL || this.firePressed;
    this.firePressed = false;
    return v;
  }

  consumeLeftClick() {
    if (this.uiBlocked) {
      this._leftClickPending = false;
      return false;
    }
    const v = this._leftClickPending;
    this._leftClickPending = false;
    return v;
  }

  suppressMouseFireUntilRelease() {
    this._suppressMouseHold = true;
    this.firePressed = false;
    this._leftClickPending = false;
  }

  consumeBounceFire() {
    if (this.uiBlocked) {
      this.bounceFirePressed = false;
      return false;
    }
    const v = this.bounceFirePressed;
    this.bounceFirePressed = false;
    return v;
  }
}
