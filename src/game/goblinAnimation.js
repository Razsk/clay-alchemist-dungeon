import * as THREE from 'three';
import { quantizeTime } from './animTiming.js';

const LOWER_BODY_NODES = new Set(['leftleg', 'rightleg']);

function quantize12(t) {
  return quantizeTime(t);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function extractNodeNameFromTrack(trackName = '') {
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

function isLootBagScaleTrack(track) {
  const name = (track?.name || '').toLowerCase();
  return name.includes('lootbag') && name.endsWith('.scale');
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

function restoreNodeRotOnly(rest) {
  if (!rest || !rest.node) return;
  const { node } = rest;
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

/**
 * Stop-motion 12-fps goblin animation controller (Grunt, Bomber, Brute, Thief).
 * - Drives Blender-exported glTF `Idle`, `Walk`, and `Attack` clips via THREE.AnimationMixer.
 * - Splits `Walk` (lower body) + `Attack` (upper body) cleanly for `walk_attack`.
 * - Never writes `LootBag.scale` so Thief runtime coin-steal bag scaling keeps working intact.
 * - Provides clean procedural fallback when clips are missing or running under mock rigs.
 */
export class GoblinAnimator {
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
      lootBag: findRigNode(mesh, 'LootBag'),
    };

    this._rest = {
      torso: captureNodeRest(this.rig.torso),
      head: captureNodeRest(this.rig.head),
      lArm: captureNodeRest(this.rig.lArm),
      rArm: captureNodeRest(this.rig.rArm),
      lLeg: captureNodeRest(this.rig.lLeg),
      rLeg: captureNodeRest(this.rig.rLeg),
      lootBag: captureNodeRest(this.rig.lootBag),
    };

    this.clipsLoaded = [];
    this._clips = {
      idle: this._sanitizeClip(findClipByName(this.animations, 'Idle')),
      walk: this._sanitizeClip(findClipByName(this.animations, 'Walk')),
      attack: this._sanitizeClip(findClipByName(this.animations, 'Attack')),
    };
    if (this._clips.idle) this.clipsLoaded.push(this._clips.idle.name || 'Idle');
    if (this._clips.walk) this.clipsLoaded.push(this._clips.walk.name || 'Walk');
    if (this._clips.attack) this.clipsLoaded.push(this._clips.attack.name || 'Attack');

    this.mixer = null;
    this._actions = {
      idle: null,
      walk: null,
      walkLower: null,
      attack: null,
      attackUpper: null,
    };
    this._hasUpperClip = false;
    this._hasLowerWalkClip = false;
    this.mode = 'procedural';

    this._initMixer();

    this.state = 'idle';
    this.animTime = 0;
    this.walkTime = 0;
    this.attackRemaining = 0;
    this.attackDuration = 0.58;
    this.attackElapsed = 0;
    this._lastMixerKey = null;
    this._lastMixerState = null;
    this._disposed = false;
  }

  _sanitizeClip(clip) {
    if (!hasRealTrackData(clip)) return clip;
    const filtered = clip.tracks.filter((t) => !isLootBagScaleTrack(t));
    if (filtered.length === clip.tracks.length) return clip;
    return new THREE.AnimationClip(clip.name, clip.duration, filtered.map((t) => t.clone()));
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

      if (hasRealTrackData(this._clips.attack)) {
        const atkClip = this._clips.attack;
        const act = mixer.clipAction(atkClip);
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
        act.enabled = true;
        act.setEffectiveWeight(0);
        act.play();
        this._actions.attack = act;

        const upperTracks = atkClip.tracks.filter((t) => !isLowerBodyTrack(t));
        if (upperTracks.length > 0) {
          const atkUpperClip = new THREE.AnimationClip(
            `${atkClip.name || 'Attack'}__Upper`,
            atkClip.duration,
            upperTracks.map((t) => t.clone()),
          );
          const upperAct = mixer.clipAction(atkUpperClip);
          upperAct.setLoop(THREE.LoopOnce, 1);
          upperAct.clampWhenFinished = true;
          upperAct.enabled = true;
          upperAct.setEffectiveWeight(0);
          upperAct.play();
          this._actions.attackUpper = upperAct;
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

  triggerAttack(duration = 0.58) {
    if (this._disposed) return;
    this.attackDuration = Math.max(0.10, Number(duration) || 0.58);
    this.attackRemaining = this.attackDuration;
    this.attackElapsed = 0;
  }

  _setActionWeights(idleW = 0, walkW = 0, walkLowerW = 0, attackW = 0, attackUpperW = 0) {
    const a = this._actions;
    if (a.idle) { a.idle.setEffectiveWeight(idleW); a.idle.enabled = idleW > 0; }
    if (a.walk) { a.walk.setEffectiveWeight(walkW); a.walk.enabled = walkW > 0; }
    if (a.walkLower) { a.walkLower.setEffectiveWeight(walkLowerW); a.walkLower.enabled = walkLowerW > 0; }
    if (a.attack) { a.attack.setEffectiveWeight(attackW); a.attack.enabled = attackW > 0; }
    if (a.attackUpper) { a.attackUpper.setEffectiveWeight(attackUpperW); a.attackUpper.enabled = attackUpperW > 0; }
  }

  _restoreAllRest() {
    restoreNodeRest(this._rest.torso);
    restoreNodeRest(this._rest.head);
    restoreNodeRest(this._rest.lArm);
    restoreNodeRest(this._rest.rArm);
    restoreNodeRest(this._rest.lLeg);
    restoreNodeRest(this._rest.rLeg);
    // Rotation only on LootBag so runtime coin-steal scaling is never clobbered
    restoreNodeRotOnly(this._rest.lootBag);
  }

  _applyProcedural(state, qAnimTime, qWalkTime, qAttackProgress) {
    this._restoreAllRest();
    if (state === 'attack' || state === 'walk_attack') {
      const p = Math.sin(qAttackProgress * Math.PI);
      const sw = state === 'walk_attack' ? Math.sin(qWalkTime * 9.5) * 0.34 : 0;
      setNodeRotation(this._rest.lLeg, sw, 0, 0);
      setNodeRotation(this._rest.rLeg, -sw, 0, 0);
      setNodeRotation(this._rest.torso, p * 0.25, -p * 0.25, 0);
      setNodeRotation(this._rest.rArm, -p * 1.25, 0, 0);
      setNodeRotation(this._rest.lArm, p * 0.35, 0, 0);
      return;
    }
    if (state === 'walk') {
      const sw = Math.sin(qWalkTime * 9.5) * 0.38;
      setNodeRotation(this._rest.lLeg, sw, 0, 0);
      setNodeRotation(this._rest.rLeg, -sw, 0, 0);
      setNodeRotation(this._rest.lArm, -sw * 0.9, 0, 0);
      setNodeRotation(this._rest.rArm, sw * 0.9, 0, 0);
      return;
    }
    const breath = Math.sin(qAnimTime * 2.6);
    setNodeRotation(this._rest.torso, breath * 0.02, 0, 0);
    setNodeRotation(this._rest.head, -breath * 0.02, 0, Math.sin(qAnimTime * 1.7) * 0.04);
  }

  _applyRootScaleForState(state, qWalkTime, hurt, opts = {}) {
    if (!this.rootMesh?.scale?.set) return;
    if (hurt) {
      this.rootMesh.scale.set(0.94, 1.09, 0.94);
      return;
    }
    if (opts.chargeWindup) {
      const jitter = Math.sin(quantize12(this.animTime) * 28) * 0.025;
      this.rootMesh.scale.set(1.12 + jitter, 0.85, 1.12 + jitter);
      return;
    }
    if (opts.charging) {
      const stomp = Math.abs(Math.sin(qWalkTime * 11.5));
      this.rootMesh.scale.set(0.96 + stomp * 0.08, 1.04 - stomp * 0.10, 1.08);
      return;
    }
    if (state === 'walk' || state === 'walk_attack') {
      const amp =
        opts.roleStyle === 'brute' ? 0.085
          : opts.roleStyle === 'thief' ? 0.075
            : opts.roleStyle === 'bomber' ? 0.048
              : 0.065;
      const bounce = Math.abs(Math.sin(qWalkTime * 9.5)) * amp;
      this.rootMesh.scale.set(1.0 + bounce * 0.4, 1.0 - bounce * 0.6, 1.0 + bounce * 0.4);
      return;
    }
    const breath = Math.sin(quantize12(this.animTime) * 2.6);
    this.rootMesh.scale.set(1.0, 1.0 + breath * 0.012, 1.0);
  }

  update(dt = 0, opts = {}) {
    if (this._disposed || !this.rootMesh) return this.getState();

    const safeDt = Math.max(0, Number(dt) || 0);
    const moving = Boolean(opts.moving);
    const hurt = Boolean(opts.hurt);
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

    if (this.attackRemaining > 0) {
      this.attackElapsed += safeDt;
      this.attackRemaining = Math.max(0, this.attackRemaining - safeDt);
    }
    const attacking = this.attackRemaining > 0;
    const attackProgress = attacking
      ? clamp01(this.attackElapsed / Math.max(0.10, this.attackDuration))
      : 0;

    if (moving && attacking) {
      this.state = 'walk_attack';
    } else if (attacking) {
      this.state = 'attack';
    } else if (moving) {
      this.state = 'walk';
    } else {
      this.state = 'idle';
    }

    const qAnimTime = quantize12(this.animTime);
    const qWalkTime = quantize12(this.walkTime);
    const qAttackProgress = attacking
      ? clamp01(quantize12(attackProgress * this.attackDuration) / Math.max(0.10, this.attackDuration))
      : 0;

    if (this.mode === 'mixer' && this.mixer) {
      const mixerKey = `${this.state}|${qAnimTime.toFixed(4)}|${qWalkTime.toFixed(4)}|${qAttackProgress.toFixed(4)}`;
      if (mixerKey !== this._lastMixerKey) {
        if (this.state !== this._lastMixerState) {
          this._restoreAllRest();
        }
        this._lastMixerKey = mixerKey;
        this._lastMixerState = this.state;

        let handled = false;
        if (this.state === 'idle' && this._actions.idle) {
          const dur = Math.max(1e-4, this._clips.idle.duration || 1);
          this._actions.idle.time = qAnimTime % dur;
          this._setActionWeights(1, 0, 0, 0, 0);
          this.mixer.update(0);
          handled = true;
        } else if (this.state === 'walk' && this._actions.walk) {
          const dur = Math.max(1e-4, this._clips.walk.duration || 0.667);
          this._actions.walk.time = qWalkTime % dur;
          this._setActionWeights(0, 1, 0, 0, 0);
          this.mixer.update(0);
          handled = true;
        } else if (this.state === 'attack' && this._actions.attack) {
          const dur = Math.max(1e-4, this._clips.attack.duration || 0.583);
          this._actions.attack.time = Math.min(dur, qAttackProgress * dur);
          this._setActionWeights(0, 0, 0, 1, 0);
          this.mixer.update(0);
          handled = true;
        } else if (this.state === 'walk_attack' && this._actions.walkLower && this._actions.attackUpper && this._hasLowerWalkClip && this._hasUpperClip) {
          const wDur = Math.max(1e-4, this._clips.walk.duration || 0.667);
          const aDur = Math.max(1e-4, this._clips.attack.duration || 0.583);
          this._actions.walkLower.time = qWalkTime % wDur;
          this._actions.attackUpper.time = Math.min(aDur, qAttackProgress * aDur);
          this._setActionWeights(0, 0, 1, 0, 1);
          this.mixer.update(0);
          handled = true;
        }

        if (!handled) {
          this._setActionWeights(0, 0, 0, 0, 0);
          this._applyProcedural(this.state, qAnimTime, qWalkTime, qAttackProgress);
        }
      }
      this._applyRootScaleForState(this.state, qWalkTime, hurt, opts);
    } else {
      this._applyProcedural(this.state, qAnimTime, qWalkTime, qAttackProgress);
      this._applyRootScaleForState(this.state, qWalkTime, hurt, opts);
    }

    return this.getState();
  }

  getState() {
    return {
      state: this.state,
      mode: this.mode,
      clipsLoaded: [...this.clipsLoaded],
      attackRemaining: Number(this.attackRemaining.toFixed(4)),
      walkTime: Number(this.walkTime.toFixed(4)),
      animTime: Number(this.animTime.toFixed(4)),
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
    this._actions = { idle: null, walk: null, walkLower: null, attack: null, attackUpper: null };
  }
}
