/**
 * First-class Twin-Stick Controls + Smooth Camera Rotation:
 *  - Left Stick / WASD: camera-relative movement (Up always moves away from camera!)
 *  - Right Stick / Arrow Keys / Mouse: 360° aiming & potion throwing
 *  - Middle Mouse Click (without scrolling or dragging): throw selected potion in Bouncing Mode
 *  - Camera Rotation: Q/E, Right Drag (or Middle Drag), Gamepad LB/RB; R resets to 45° default
 *  - Dash: Space / Shift / Gamepad LT or A
 *  - Potion Switch: 1/2/3/4, Mouse Wheel, Tab, Gamepad Y
 *  - Clean Chest / Alchemy Station / Disarm Trap Interact: F
 *  - Drink Carried Heal Elixir: 5
 *  - Use Trap Ward Kit: 6
 *  - Pause Toggle: Escape / P
 *  - Field Guide / Help Toggle: H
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
    this._middleDown = false;
    this._middleScrolled = false;
    this._middleDragged = false;
    this._middleStartX = 0;
    this._middleStartY = 0;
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

    this.selectedPotion = 'ember';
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

    this._bindEvents();
  }

  clearInputs() {
    this.keys.clear();
    this.mouseDownL = false;
    this._leftClickPending = false;
    this._suppressMouseHold = false;
    this.draggingCam = false;
    this._draggingCamR = false;
    this._draggingCamM = false;
    this._middleDown = false;
    this._middleScrolled = false;
    this._middleDragged = false;
    this.bounceFirePressed = false;
    this.dashRequested = false;
    this.interactRequested = false;
    this.firePressed = false;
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

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      const typing = this._isTypingInField(e.target);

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
      if (e.code === 'KeyR') {
        const deltaFromDefault = Math.atan2(
          Math.sin(this.cameraYaw - this.defaultYaw),
          Math.cos(this.cameraYaw - this.defaultYaw),
        );
        this.cameraYaw = this.defaultYaw + deltaFromDefault;
        this.targetYaw = this.defaultYaw;
        this.targetPitch = 0.84;
        this._manualCamCooldown = 0.6;
      }
      if (this.onInteract) this.onInteract();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.dom.addEventListener('mousemove', (e) => {
      this._updateMouseNDC(e);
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
    });

    this.dom.addEventListener('mousedown', (e) => {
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
        this._draggingCamR = true;
        this.draggingCam = true;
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
      if (this.uiBlocked) return;
      if (this._middleDown && (Math.abs(e.deltaY) > 0 || Math.abs(e.deltaX) > 0)) {
        this._middleScrolled = true;
      }
      if (Math.abs(e.deltaY) > 4) {
        this.cyclePotion(e.deltaY > 0 ? 1 : -1);
      }
    }, { passive: true });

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

  update(dt) {
    this._manualCamCooldown = Math.max(0, this._manualCamCooldown - dt);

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

      // Gamepad camera rotation (LB / RB) & dash
      const gp = this._getGamepad();
      if (gp) {
        if (gp.buttons[4]?.pressed) {
          this.targetYaw += rotSpeed * dt;
          this._manualCamCooldown = 0.45;
        }
        if (gp.buttons[5]?.pressed) {
          this.targetYaw -= rotSpeed * dt;
          this._manualCamCooldown = 0.45;
        }
        if (gp.buttons[0]?.pressed || gp.buttons[6]?.pressed) this.dashRequested = true;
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

  _getGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (p && p.connected) return p;
    }
    return null;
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
      const gx = gp.axes[0] || 0;
      const gy = gp.axes[1] || 0;
      if (Math.hypot(gx, gy) > 0.16) {
        sx += gx;
        sz += gy;
      }
    }

    const len = Math.hypot(sx, sz);
    if (len < 0.01) return { x: 0, z: 0 };
    if (len > 1) {
      sx /= len;
      sz /= len;
    }

    // Rotate screen-space input by cameraYaw so W ALWAYS moves away from the camera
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
   * Returns Right-Stick twin-stick aim vector in world XZ plane (if using Arrow keys or Gamepad Right Stick).
   * Returns null if player is using mouse aim or UI is blocked.
   */
  getStickAim() {
    if (this.uiBlocked) return null;

    let rx = 0;
    let ry = 0;
    if (this.keys.has('ArrowLeft')) rx -= 1;
    if (this.keys.has('ArrowRight')) rx += 1;
    if (this.keys.has('ArrowUp')) ry -= 1;
    if (this.keys.has('ArrowDown')) ry += 1;

    let stickMag = Math.hypot(rx, ry);
    let wantsThrow = stickMag > 0.1;

    const gp = this._getGamepad();
    if (gp && stickMag < 0.1) {
      const gx = gp.axes[2] || 0;
      const gy = gp.axes[3] || 0;
      const m = Math.hypot(gx, gy);
      if (m > 0.18) {
        rx = gx;
        ry = gy;
        stickMag = Math.min(1, m);
        wantsThrow = m > 0.55 || Boolean(gp.buttons[7]?.pressed);
      } else if (gp.buttons[7]?.pressed) {
        wantsThrow = true;
      }
    }

    if (stickMag < 0.1) return null;
    rx /= Math.hypot(rx, ry);
    ry /= Math.hypot(rx, ry);

    const fwdX = -Math.sin(this.cameraYaw);
    const fwdZ = -Math.cos(this.cameraYaw);
    const rgtX = Math.cos(this.cameraYaw);
    const rgtZ = -Math.sin(this.cameraYaw);
    const dist = 3.2 + stickMag * 3.8;
    return {
      dirX: rgtX * rx + fwdX * (-ry),
      dirZ: rgtZ * rx + fwdZ * (-ry),
      dist,
      wantsThrow,
    };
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
