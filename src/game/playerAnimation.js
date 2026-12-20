import * as THREE from 'three';
import { quantizeTime } from './animTiming.js';

const LOWER_BODY_NODES = new Set(['leftleg', 'rightleg']);

function quantize12(t) {
  return quantizeTime(t);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function extractNodeNameFromTrack(trackName = '') {
  // Handle Three.js glTF track naming formats:
  //   "LeftLeg.quaternion", "Armature/LeftLeg.quaternion", "Root.children[LeftLeg].quaternion"
  const propIdx = trackName.lastIndexOf('.');
  const path = propIdx >= 0 ? trackName.slice(0, propIdx) : trackName;
  const slashIdx = Math.max(path.lastIndexOf('/'), path.lastIndexOf(':'));
  const tail = slashIdx >= 0 ? path.slice(slashIdx + 1) : path;
  const bracketMatch = tail.match(/\[([^\]]+)\]$/);
  return (bracketMatch ? bracketMatch[1] : tail).trim().toLowerCase();
}

function isLowerBodyTrack(track) {
  return LOWER_BODY_NODES.has(extractNodeNameFromTrack(track?.name || ''));
}

function findRigNode(root, name) {
  if (!root) return null;
  if (typeof root.getObjectByName === 'function') {
    const direct = root.getObjectByName(name);
    if (direct) return direct;
  }
  const lower = name.toLowerCase();
  let found = null;
  if (typeof root.traverse === 'function') {
    root.traverse((obj) => {
      if (!found && obj?.name && obj.name.toLowerCase() === lower) {
        found = obj;
      }
    });
  }
  return found;
}

function findClipByName(clips, target) {
  if (!Array.isArray(clips)) return null;
  const lower = target.toLowerCase();
  return (
    clips.find((c) => (c?.name || '').toLowerCase() === lower) ||
    clips.find((c) => (c?.name || '').toLowerCase().includes(lower)) ||
    null
  );
}

function hasRealTrackData(clip) {
  return Boolean(
    clip &&
      Array.isArray(clip.tracks) &&
      clip.tracks.length > 0 &&
      clip.tracks.every((t) => typeof t?.name === 'string' && t.times && t.values),
  );
}

function captureNodeRest(node) {
  if (!node) return null;
  return {
    node,
    px: node.position?.x ?? 0,
    py: node.position?.y ?? 0,
    pz: node.position?.z ?? 0,
    rx: node.rotation?.x ?? 0,
    ry: node.rotation?.y ?? 0,
    rz: node.rotation?.z ?? 0,
    quat: node.quaternion?.clone ? node.quaternion.clone() : null,
  };
}

function restoreNodeRest(rest) {
  if (!rest || !rest.node) return;
  const { node } = rest;
  if (node.position && typeof node.position.set === 'function') {
    node.position.set(rest.px, rest.py, rest.pz);
  }
  if (rest.quat && node.quaternion && typeof node.quaternion.copy === 'function') {
    node.quaternion.copy(rest.quat);
  } else if (node.rotation) {
    node.rotation.x = rest.rx;
    node.rotation.y = rest.ry;
    node.rotation.z = rest.rz;
  }
}

function setNodeRotation(rest, dx = 0, dy = 0, dz = 0) {
  if (!rest || !rest.node || !rest.node.rotation) return;
  rest.node.rotation.x = rest.rx + dx;
  rest.node.rotation.y = rest.ry + dy;
  rest.node.rotation.z = rest.rz + dz;
}

function setNodePosOffset(rest, dx = 0, dy = 0, dz = 0) {
  if (!rest || !rest.node || !rest.node.position) return;
  rest.node.position.x = rest.px + dx;
  rest.node.position.y = rest.py + dy;
  rest.node.position.z = rest.pz + dz;
}

function evalThrowBeats(p) {
  // Exact verified glTF/Three.js sign convention for hanging limbs (-Y down, +Z forward):
  //   RightArm forward pitch is NEGATIVE X (-1.15..-1.25 rad); wind-up back is POSITIVE X (+0.85..+1.1).
  //   Torso forward lean (+Y up toward +Z) is POSITIVE X.
  const t = clamp01(p);
  if (t < 0.26) {
    // Beat 1: Anticipation wind-up
    const u = t / 0.26;
    const e = u * u * (3 - 2 * u);
    return {
      rArmX: lerp(0, 0.98, e),
      rArmZ: lerp(0, -0.14, e),
      lArmX: lerp(0, -0.42, e),
      torsoY: lerp(0, -0.34, e),
      torsoX: lerp(0, -0.06, e),
      headY: lerp(0, 0.24, e),
      headX: lerp(0, -0.05, e),
      sx: lerp(1.0, 1.04, e),
      sy: lerp(1.0, 0.95, e),
      sz: lerp(1.0, 1.04, e),
      phase: 'windup',
    };
  }
  if (t < 0.56) {
    // Beat 2: Snappy release whip
    const u = (t - 0.26) / 0.30;
    const e = Math.min(1, 1 - Math.pow(1 - u, 2.2));
    return {
      rArmX: lerp(0.98, -1.25, e),
      rArmZ: lerp(-0.14, 0.10, e),
      lArmX: lerp(-0.42, 0.48, e),
      torsoY: lerp(-0.34, 0.38, e),
      torsoX: lerp(-0.06, 0.16, e),
      headY: lerp(0.24, -0.22, e),
      headX: lerp(-0.05, 0.08, e),
      sx: 0.94,
      sy: 1.09,
      sz: 0.94,
      phase: 'release',
    };
  }
  // Beat 3: Follow-through hold -> settle back to rest
  const u = (t - 0.56) / 0.44;
  if (u < 0.38) {
    const s = u / 0.38;
    return {
      rArmX: lerp(-1.25, -0.85, s),
      rArmZ: lerp(0.10, 0.06, s),
      lArmX: lerp(0.48, 0.26, s),
      torsoY: lerp(0.38, 0.18, s),
      torsoX: lerp(0.16, 0.08, s),
      headY: lerp(-0.22, -0.10, s),
      headX: lerp(0.08, 0.04, s),
      sx: lerp(0.94, 0.98, s),
      sy: lerp(1.09, 1.02, s),
      sz: lerp(0.94, 0.98, s),
      phase: 'follow',
    };
  }
  const s = (u - 0.38) / 0.62;
  const e = s * s * (3 - 2 * s);
  return {
    rArmX: lerp(-0.85, 0, e),
    rArmZ: lerp(0.06, 0, e),
    lArmX: lerp(0.26, 0, e),
    torsoY: lerp(0.18, 0, e),
    torsoX: lerp(0.08, 0, e),
    headY: lerp(-0.10, 0, e),
    headX: lerp(0.04, 0, e),
    sx: lerp(0.98, 1.0, e),
    sy: lerp(1.02, 1.0, e),
    sz: lerp(0.98, 1.0, e),
    phase: 'recover',
  };
}

/**
 * Stop-motion 12-fps protagonist animation controller.
 * - Plays Blender-exported glTF `Idle`, `Walk`, `Throw` clips via THREE.AnimationMixer when available.
 * - Splits `Walk` (lower-body) + `Throw` (upper-body) cleanly so `walk_throw` keeps legs striding
 *   while the torso, head, and arms perform the full 3-beat throw whip!
 * - Maintains clean procedural fallback for missing clips or headless unit-test mock rigs.
 */
export class PlayerAnimator {
  constructor(mesh, animations = []) {
    this.rootMesh = mesh;
    this.animations = Array.isArray(animations) ? animations : [];

    this.rig = {
      torso: findRigNode(mesh, 'Torso'),
      head: findRigNode(mesh, 'Head'),
      lArm: findRigNode(mesh, 'LeftArm'),
      rArm: findRigNode(mesh, 'RightArm'),
      lLeg: findRigNode(mesh, 'LeftLeg'),
      rLeg: findRigNode(mesh, 'RightLeg'),
    };

    this._rest = {
      torso: captureNodeRest(this.rig.torso),
      head: captureNodeRest(this.rig.head),
      lArm: captureNodeRest(this.rig.lArm),
      rArm: captureNodeRest(this.rig.rArm),
      lLeg: captureNodeRest(this.rig.lLeg),
      rLeg: captureNodeRest(this.rig.rLeg),
    };

    this.clipsLoaded = [];
    this._clips = {
      idle: findClipByName(this.animations, 'Idle'),
      walk: findClipByName(this.animations, 'Walk'),
      throw: findClipByName(this.animations, 'Throw'),
    };
    if (this._clips.idle) this.clipsLoaded.push(this._clips.idle.name || 'Idle');
    if (this._clips.walk) this.clipsLoaded.push(this._clips.walk.name || 'Walk');
    if (this._clips.throw) this.clipsLoaded.push(this._clips.throw.name || 'Throw');

    this.mixer = null;
    this._actions = {
      idle: null,
      walk: null,
      walkLower: null,
      throw: null,
      throwUpper: null,
    };
    this._hasUpperClip = false;
    this._hasLowerWalkClip = false;
    this.mode = 'procedural';

    this._initMixer();

    this.state = 'idle';
    this.animTime = 0;
    this.walkTime = 0;
    this.throwRemaining = 0;
    this.throwDuration = 0.42;
    this.throwElapsed = 0;
    this._lastLegSwing = 0;
    this._lastRightArmAngle = 0;
    this._lastMixerKey = null;
    this._lastMixerState = null;
    this._disposed = false;
  }

  _initMixer() {
    if (!this.rootMesh || !this.rootMesh.isObject3D) return;
    const usable = Object.values(this._clips).some((c) => hasRealTrackData(c));
    if (!usable) return;

    try {
      const mixer = new THREE.AnimationMixer(this.rootMesh);

      if (hasRealTrackData(this._clips.idle)) {
        const act = mixer.clipAction(this._clips.idle);
        act.setLoop(THREE.LoopRepeat, Infinity);
        act.enabled = true;
        act.setEffectiveWeight(0);
        act.play();
        this._actions.idle = act;
      }

      if (hasRealTrackData(this._clips.walk)) {
        const walkClip = this._clips.walk;
        const act = mixer.clipAction(walkClip);
        act.setLoop(THREE.LoopRepeat, Infinity);
        act.enabled = true;
        act.setEffectiveWeight(0);
        act.play();
        this._actions.walk = act;

        const lowerTracks = walkClip.tracks.filter((t) => isLowerBodyTrack(t));
        if (lowerTracks.length > 0) {
          const walkLowerClip = new THREE.AnimationClip(
            `${walkClip.name || 'Walk'}__Lower`,
            walkClip.duration,
            lowerTracks.map((t) => t.clone()),
          );
          const lowerAct = mixer.clipAction(walkLowerClip);
          lowerAct.setLoop(THREE.LoopRepeat, Infinity);
          lowerAct.enabled = true;
          lowerAct.setEffectiveWeight(0);
          lowerAct.play();
          this._actions.walkLower = lowerAct;
          this._hasLowerWalkClip = true;
        }
      }

      if (hasRealTrackData(this._clips.throw)) {
        const throwClip = this._clips.throw;
        const act = mixer.clipAction(throwClip);
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
        act.enabled = true;
        act.setEffectiveWeight(0);
        act.play();
        this._actions.throw = act;

        const upperTracks = throwClip.tracks.filter((t) => !isLowerBodyTrack(t));
        if (upperTracks.length > 0) {
          const throwUpperClip = new THREE.AnimationClip(
            `${throwClip.name || 'Throw'}__Upper`,
            throwClip.duration,
            upperTracks.map((t) => t.clone()),
          );
          const upperAct = mixer.clipAction(throwUpperClip);
          upperAct.setLoop(THREE.LoopOnce, 1);
          upperAct.clampWhenFinished = true;
          upperAct.enabled = true;
          upperAct.setEffectiveWeight(0);
          upperAct.play();
          this._actions.throwUpper = upperAct;
          this._hasUpperClip = true;
        }
      }

      this.mixer = mixer;
      this.mode = 'mixer';
    } catch {
      this.mixer = null;
      this.mode = 'procedural';
    }
  }

  triggerThrow(duration = 0.42) {
    if (this._disposed) return;
    this.throwDuration = Math.max(0.05, Number(duration) || 0.42);
    this.throwRemaining = this.throwDuration;
    this.throwElapsed = 0;
  }

  _setActionWeights(idleW = 0, walkW = 0, walkLowerW = 0, throwW = 0, throwUpperW = 0) {
    const a = this._actions;
    if (a.idle) { a.idle.setEffectiveWeight(idleW); a.idle.enabled = idleW > 0; }
    if (a.walk) { a.walk.setEffectiveWeight(walkW); a.walk.enabled = walkW > 0; }
    if (a.walkLower) { a.walkLower.setEffectiveWeight(walkLowerW); a.walkLower.enabled = walkLowerW > 0; }
    if (a.throw) { a.throw.setEffectiveWeight(throwW); a.throw.enabled = throwW > 0; }
    if (a.throwUpper) { a.throwUpper.setEffectiveWeight(throwUpperW); a.throwUpper.enabled = throwUpperW > 0; }
  }

  _restoreAllRest() {
    restoreNodeRest(this._rest.torso);
    restoreNodeRest(this._rest.head);
    restoreNodeRest(this._rest.lArm);
    restoreNodeRest(this._rest.rArm);
    restoreNodeRest(this._rest.lLeg);
    restoreNodeRest(this._rest.rLeg);
  }

  _applyProceduralIdle(qTime) {
    const breath = Math.sin(qTime * 2.8);
    const sway = Math.sin(qTime * 1.9);
    setNodePosOffset(this._rest.torso, 0, Math.max(0, breath) * 0.014, 0);
    setNodeRotation(this._rest.torso, breath * 0.018, sway * 0.025, 0);
    setNodeRotation(this._rest.head, -breath * 0.025, 0, sway * 0.045);
    setNodeRotation(this._rest.lArm, sway * 0.05, 0, 0.03);
    setNodeRotation(this._rest.rArm, -sway * 0.05, 0, -0.03);
    setNodeRotation(this._rest.lLeg, 0, 0, 0);
    setNodeRotation(this._rest.rLeg, 0, 0, 0);
    if (this.rootMesh?.scale?.set) {
      this.rootMesh.scale.set(1.0, 1.0 + breath * 0.012, 1.0);
    }
  }

  _applyProceduralWalkLower(qWalkTime) {
    const phase = qWalkTime * 9.5;
    const sw = Math.sin(phase) * 0.44;
    setNodeRotation(this._rest.lLeg, sw, 0, 0);
    setNodeRotation(this._rest.rLeg, -sw, 0, 0);
    return { phase, sw };
  }

  _applyProceduralWalkUpper(phase, sw) {
    const bounce = Math.abs(Math.sin(phase)) * 0.07;
    setNodePosOffset(this._rest.torso, 0, bounce * 0.52, 0);
    setNodeRotation(this._rest.torso, 0.05, -sw * 0.28, sw * 0.05);
    setNodeRotation(this._rest.head, -0.03, sw * 0.14, Math.sin(phase) * 0.045);
    setNodeRotation(this._rest.lArm, -sw * 0.95, 0, 0);
    setNodeRotation(this._rest.rArm, sw * 0.95, 0, 0);
    if (this.rootMesh?.scale?.set) {
      this.rootMesh.scale.set(1.0 + bounce * 0.4, 1.0 - bounce * 0.6, 1.0 + bounce * 0.4);
    }
  }

  _applyProceduralThrowUpper(progress, walkBounce = 0) {
    const beat = evalThrowBeats(progress);
    setNodePosOffset(this._rest.torso, 0, walkBounce * 0.35, 0);
    setNodeRotation(this._rest.torso, beat.torsoX, beat.torsoY, 0);
    setNodeRotation(this._rest.head, beat.headX, beat.headY, 0);
    setNodeRotation(this._rest.lArm, beat.lArmX, 0, 0);
    setNodeRotation(this._rest.rArm, beat.rArmX, 0, beat.rArmZ);
    if (this.rootMesh?.scale?.set) {
      this.rootMesh.scale.set(beat.sx, beat.sy, beat.sz);
    }
  }

  _applyProceduralDash(qTime) {
    const pulse = Math.sin(qTime * 18) * 0.04;
    setNodePosOffset(this._rest.torso, 0, -0.03, 0);
    setNodeRotation(this._rest.torso, 0.28, 0, 0);
    setNodeRotation(this._rest.head, -0.18, 0, 0);
    setNodeRotation(this._rest.lArm, 0.58 + pulse, 0, 0);
    setNodeRotation(this._rest.rArm, 0.58 - pulse, 0, 0);
    setNodeRotation(this._rest.lLeg, 0.35, 0, 0);
    setNodeRotation(this._rest.rLeg, -0.30, 0, 0);
    if (this.rootMesh?.scale?.set) {
      this.rootMesh.scale.set(1.18, 0.78, 1.18);
    }
  }

  _applyRootScaleForState(state, qWalkTime, throwProgress) {
    if (!this.rootMesh?.scale?.set) return;
    if (state === 'dash') {
      this.rootMesh.scale.set(1.18, 0.78, 1.18);
      return;
    }
    if (state === 'throw' || state === 'walk_throw') {
      const beat = evalThrowBeats(throwProgress);
      this.rootMesh.scale.set(beat.sx, beat.sy, beat.sz);
      return;
    }
    if (state === 'walk') {
      const bounce = Math.abs(Math.sin(qWalkTime * 9.5)) * 0.07;
      this.rootMesh.scale.set(1.0 + bounce * 0.4, 1.0 - bounce * 0.6, 1.0 + bounce * 0.4);
      return;
    }
    const breath = Math.sin(quantize12(this.animTime) * 2.8);
    this.rootMesh.scale.set(1.0, 1.0 + breath * 0.012, 1.0);
  }

  update(dt = 0, opts = {}) {
    if (this._disposed || !this.rootMesh) return this.getState();

    const safeDt = Math.max(0, Number(dt) || 0);
    const moving = Boolean(opts.moving);
    const dashActive = Boolean(opts.dashActive);
    const speedRatio = Number.isFinite(opts.speedRatio) ? Math.max(0.25, opts.speedRatio) : 1.0;
    const explicitTime = Number.isFinite(opts.time) ? opts.time : 0;

    if (safeDt > 0) {
      this.animTime += safeDt;
    } else if (explicitTime > 0) {
      this.animTime = explicitTime;
    }

    if (moving) {
      this.walkTime += safeDt * speedRatio;
    }

    const wasThrowing = this.throwRemaining > 0;
    let throwProgress = 0;
    if (wasThrowing) {
      this.throwElapsed += safeDt;
      this.throwRemaining = Math.max(0, this.throwRemaining - safeDt);
      throwProgress = clamp01(this.throwElapsed / Math.max(0.05, this.throwDuration));
    }
    const throwing = this.throwRemaining > 0;

    if (dashActive) {
      this.state = 'dash';
    } else if (moving && throwing) {
      this.state = 'walk_throw';
    } else if (throwing) {
      this.state = 'throw';
    } else if (moving) {
      this.state = 'walk';
    } else {
      this.state = 'idle';
    }

    // 12-fps stop-motion quantized evaluation times
    const qAnimTime = quantize12(this.animTime);
    const qWalkTime = quantize12(this.walkTime);
    const qThrowProgress = throwing
      ? clamp01(quantize12(Math.max(0, throwProgress * this.throwDuration)) / Math.max(0.05, this.throwDuration))
      : 0;

    if (this.mode === 'mixer' && this.mixer) {
      const mixerKey = `${this.state}|${qAnimTime.toFixed(4)}|${qWalkTime.toFixed(4)}|${qThrowProgress.toFixed(4)}`;
      if (mixerKey === this._lastMixerKey) {
        this._lastLegSwing = this.rig.lLeg?.rotation?.x ?? 0;
        this._lastRightArmAngle = this.rig.rArm?.rotation?.x ?? 0;
        return this.getState();
      }

      const stateChanged = this.state !== this._lastMixerState;
      if (stateChanged) {
        this._restoreAllRest();
      }
      this._lastMixerKey = mixerKey;
      this._lastMixerState = this.state;

      let handledByMixer = false;

      if (this.state === 'idle' && this._actions.idle) {
        const dur = Math.max(1e-4, this._clips.idle.duration || 1);
        this._actions.idle.time = qAnimTime % dur;
        this._setActionWeights(1, 0, 0, 0, 0);
        this.mixer.update(0);
        handledByMixer = true;
      } else if (this.state === 'walk' && this._actions.walk) {
        const dur = Math.max(1e-4, this._clips.walk.duration || 0.667);
        this._actions.walk.time = qWalkTime % dur;
        this._setActionWeights(0, 1, 0, 0, 0);
        this.mixer.update(0);
        handledByMixer = true;
      } else if (this.state === 'throw' && this._actions.throw) {
        const dur = Math.max(1e-4, this._clips.throw.duration || 0.5);
        this._actions.throw.time = Math.min(dur, qThrowProgress * dur);
        this._setActionWeights(0, 0, 0, 1, 0);
        this.mixer.update(0);
        handledByMixer = true;
      } else if (this.state === 'walk_throw') {
        if (this._actions.walkLower && this._actions.throwUpper && this._hasLowerWalkClip && this._hasUpperClip) {
          const wDur = Math.max(1e-4, this._clips.walk.duration || 0.667);
          const tDur = Math.max(1e-4, this._clips.throw.duration || 0.5);
          this._actions.walkLower.time = qWalkTime % wDur;
          this._actions.throwUpper.time = Math.min(tDur, qThrowProgress * tDur);
          this._setActionWeights(0, 0, 1, 0, 1);
          this.mixer.update(0);
          handledByMixer = true;
        } else if (this._actions.walk) {
          // Hybrid fallback: glTF Walk legs underneath + procedural upper-body throw whip
          const wDur = Math.max(1e-4, this._clips.walk.duration || 0.667);
          this._actions.walk.time = qWalkTime % wDur;
          this._setActionWeights(0, 1, 0, 0, 0);
          this.mixer.update(0);
          this._applyProceduralThrowUpper(qThrowProgress, Math.abs(Math.sin(qWalkTime * 9.5)) * 0.07);
          handledByMixer = true;
        }
      }

      if (handledByMixer) {
        this._applyRootScaleForState(this.state, qWalkTime, qThrowProgress);
      } else {
        this._setActionWeights(0, 0, 0, 0, 0);
        this._restoreAllRest();
        if (this.state === 'dash') {
          this._applyProceduralDash(qAnimTime);
        } else if (this.state === 'walk_throw') {
          const w = this._applyProceduralWalkLower(qWalkTime);
          this._applyProceduralThrowUpper(qThrowProgress, Math.abs(Math.sin(w.phase)) * 0.07);
        } else if (this.state === 'throw') {
          this._applyProceduralThrowUpper(qThrowProgress, 0);
        } else if (this.state === 'walk') {
          const w = this._applyProceduralWalkLower(qWalkTime);
          this._applyProceduralWalkUpper(w.phase, w.sw);
        } else {
          this._applyProceduralIdle(qAnimTime);
        }
      }
    } else {
      this._restoreAllRest();
      if (this.state === 'dash') {
        this._applyProceduralDash(qAnimTime);
      } else if (this.state === 'walk_throw') {
        const w = this._applyProceduralWalkLower(qWalkTime);
        this._applyProceduralThrowUpper(qThrowProgress, Math.abs(Math.sin(w.phase)) * 0.07);
      } else if (this.state === 'throw') {
        this._applyProceduralThrowUpper(qThrowProgress, 0);
      } else if (this.state === 'walk') {
        const w = this._applyProceduralWalkLower(qWalkTime);
        this._applyProceduralWalkUpper(w.phase, w.sw);
      } else {
        this._applyProceduralIdle(qAnimTime);
      }
    }

    this._lastLegSwing = this.rig.lLeg?.rotation?.x ?? 0;
    this._lastRightArmAngle = this.rig.rArm?.rotation?.x ?? 0;

    return this.getState();
  }

  getState() {
    return {
      state: this.state,
      mode: this.mode,
      clipsLoaded: [...this.clipsLoaded],
      throwRemaining: Number(this.throwRemaining.toFixed(4)),
      walkTime: Number(this.walkTime.toFixed(4)),
      animTime: Number(this.animTime.toFixed(4)),
      legSwing: Number(this._lastLegSwing.toFixed(4)),
      rightArmAngle: Number(this._lastRightArmAngle.toFixed(4)),
    };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (this.mixer) {
      this.mixer.stopAllAction();
      if (this.rootMesh) {
        this.mixer.uncacheRoot(this.rootMesh);
      }
      this.mixer = null;
    }
    this._actions = { idle: null, walk: null, walkLower: null, throw: null, throwUpper: null };
  }
}
