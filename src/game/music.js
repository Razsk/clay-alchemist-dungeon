/**
 * Procedural Web Audio mystical D-Dorian/Lydian sanctum theme that fades in smoothly
 * near the floor exit portal, plus a subtle active-trap pizzicato tension cue that
 * ducks gently beneath the portal music.
 */
const ARP_NOTES = [293.66, 329.63, 349.23, 440.0, 523.25, 587.33, 659.25, 739.99];
const CHIME_NOTES = [1174.66, 1318.51, 1479.98, 1760.0];
const TRAP_PIZZ_NOTES = [146.83, 155.56, 146.83, 207.65]; // D3 - Eb3 - D3 - Ab3
const EXPLORE_NOTES = [146.83, 220.0, 261.63, 293.66, 220.0, 174.61, 196.0, 220.0]; // Warm D-Dorian marimba pulse
const BOSS_OSTINATO = [73.42, 77.78, 73.42, 110.0, 73.42, 87.31, 82.41, 77.78]; // Driving D-Phrygian brass-kiln bass
const VICTORY_FANFARE = [293.66, 369.99, 440.0, 587.33, 739.99, 880.0]; // Radiant D-Lydian triumph arpeggio
const FAR_DIST = 14.5;
const NEAR_DIST = 4.5;
const FAR_TRAP = 7.8;
const NEAR_TRAP = 2.8;

function smoothstep01(dist, near, far) {
  if (!Number.isFinite(dist) || dist >= far) return 0;
  if (dist <= near) return 1;
  const u = 1 - (dist - near) / (far - near);
  return u * u * (3 - 2 * u);
}

export class PortalMusicManager {
  constructor(audio) {
    this.audio = audio;
    this.musicVolume = 0.70;
    this.paused = false;

    this._proximity = 0;
    this._currentGain = 0;
    this._trapGainVal = 0;
    this._exploreGainVal = 0;
    this._bossGainVal = 0;
    this._ctxRef = null;
    this._masterGain = null;
    this._trapGain = null;
    this._exploreGain = null;
    this._bossGain = null;
    this._droneOscs = [];
    this._stepTimer = 0;
    this._arpIdx = 0;
    this._chimeTimer = 1.4;
    this._trapTimer = 0.25;
    this._trapIdx = 0;
    this._exploreTimer = 0.35;
    this._exploreIdx = 0;
    this._bossTimer = 0.2;
    this._bossIdx = 0;
  }

  setVolume(v) {
    const num = Number(v);
    this.musicVolume = Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 0;
  }

  setPaused(bool) {
    this.paused = Boolean(bool);
    if (this.paused && this._ctxRef) {
      try {
        if (this._masterGain) this._masterGain.gain.setTargetAtTime(0, this._ctxRef.currentTime, 0.08);
        if (this._trapGain) this._trapGain.gain.setTargetAtTime(0, this._ctxRef.currentTime, 0.08);
        if (this._exploreGain) this._exploreGain.gain.setTargetAtTime(0, this._ctxRef.currentTime, 0.08);
        if (this._bossGain) this._bossGain.gain.setTargetAtTime(0, this._ctxRef.currentTime, 0.08);
      } catch {
        // Ignore closed context
      }
    }
  }

  getGain() {
    return this._currentGain;
  }

  getTrapCueGain() {
    return this._trapGainVal;
  }

  getExploreGain() {
    return this._exploreGainVal;
  }

  _ensureGraph(ctx) {
    if (this._ctxRef === ctx && this._masterGain && this._trapGain && this._exploreGain) return true;
    this.dispose();
    try {
      const master = ctx.createGain();
      master.gain.setValueAtTime(0, ctx.currentTime);
      master.connect(ctx.destination);

      const trapBus = ctx.createGain();
      trapBus.gain.setValueAtTime(0, ctx.currentTime);
      trapBus.connect(ctx.destination);

      const exploreBus = ctx.createGain();
      exploreBus.gain.setValueAtTime(0, ctx.currentTime);
      exploreBus.connect(ctx.destination);

      const bossBus = ctx.createGain();
      bossBus.gain.setValueAtTime(0, ctx.currentTime);
      bossBus.connect(ctx.destination);

      const droneFilter = ctx.createBiquadFilter();
      droneFilter.type = 'lowpass';
      droneFilter.frequency.setValueAtTime(420, ctx.currentTime);
      droneFilter.Q.setValueAtTime(1.2, ctx.currentTime);

      const droneGain = ctx.createGain();
      droneGain.gain.setValueAtTime(0.32, ctx.currentTime);
      droneFilter.connect(droneGain).connect(master);

      const padFreqs = [
        { f: 73.42, type: 'sine', g: 0.55 },
        { f: 110.0, type: 'triangle', g: 0.28 },
        { f: 164.81, type: 'sine', g: 0.16 },
      ];
      const oscs = [];
      for (const spec of padFreqs) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = spec.type;
        osc.frequency.setValueAtTime(spec.f, ctx.currentTime);
        g.gain.setValueAtTime(spec.g, ctx.currentTime);
        osc.connect(g).connect(droneFilter);
        osc.start(ctx.currentTime);
        oscs.push(osc);
      }

      this._ctxRef = ctx;
      this._masterGain = master;
      this._trapGain = trapBus;
      this._exploreGain = exploreBus;
      this._bossGain = bossBus;
      this._droneOscs = oscs;
      return true;
    } catch {
      return false;
    }
  }

  _playCelesta(ctx, freq) {
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const g = ctx.createGain();
      const og = ctx.createGain();

      osc.type = 'triangle';
      overtone.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      overtone.frequency.setValueAtTime(freq * 2, t);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);
      og.gain.setValueAtTime(0.25, t);

      osc.connect(g).connect(this._masterGain);
      overtone.connect(og).connect(g);
      osc.start(t);
      overtone.start(t);
      osc.stop(t + 1.12);
      overtone.stop(t + 1.12);
    } catch {
      // Ignore audio shutdown races
    }
  }

  _playChime(ctx, freq) {
    try {
      const t = ctx.currentTime;
      const echoes = [
        { delay: 0, gain: 0.14 },
        { delay: 0.28, gain: 0.075 },
        { delay: 0.56, gain: 0.036 },
      ];
      for (const e of echoes) {
        const start = t + e.delay;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(e.gain, start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 1.45);
        osc.connect(g).connect(this._masterGain);
        osc.start(start);
        osc.stop(start + 1.5);
      }
    } catch {
      // Ignore audio shutdown races
    }
  }

  _playTrapCue(ctx, trapType = 'spikes') {
    if (!this._trapGain) return;
    try {
      const t = ctx.currentTime;
      const note = TRAP_PIZZ_NOTES[this._trapIdx % TRAP_PIZZ_NOTES.length];
      this._trapIdx++;

      if (trapType === 'goo') {
        // Murky slow bass pulse
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(note * 0.5, t);
        osc.frequency.exponentialRampToValueAtTime(note * 0.44, t + 0.36);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(290, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.45, t + 0.035);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
        osc.connect(lp).connect(g).connect(this._trapGain);
        osc.start(t);
        osc.stop(t + 0.45);
        return;
      }

      if (trapType === 'pentagram') {
        // Eerie glass harmonic shimmer
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(note * 4.0, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.19, t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
        osc.connect(g).connect(this._trapGain);
        osc.start(t);
        osc.stop(t + 0.88);
        return;
      }

      // Default: taut muted pizzicato pluck + faint woodblock tick for spikes/flame
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note, t);
      osc.frequency.exponentialRampToValueAtTime(note * 0.96, t + 0.16);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(640, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.36, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      osc.connect(lp).connect(g).connect(this._trapGain);
      osc.start(t);
      osc.stop(t + 0.21);

      if (this._trapIdx % 2 === 0) {
        const tick = ctx.createOscillator();
        const tg = ctx.createGain();
        tick.type = 'sine';
        tick.frequency.setValueAtTime(920, t + 0.14);
        tick.frequency.exponentialRampToValueAtTime(620, t + 0.17);
        tg.gain.setValueAtTime(0.08, t + 0.14);
        tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        tick.connect(tg).connect(this._trapGain);
        tick.start(t + 0.14);
        tick.stop(t + 0.19);
      }
    } catch {
      // Ignore shutdown races
    }
  }

  _playExplorePulse(ctx, freq) {
    if (!this._exploreGain) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.28, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      osc.connect(lp).connect(g).connect(this._exploreGain);
      osc.start(t);
      osc.stop(t + 0.38);
    } catch {
      // Ignore shutdown races
    }
  }

  _playBossPulse(ctx, freq, phase = 1, stepIdx = 0) {
    if (!this._bossGain) return;
    try {
      const t = ctx.currentTime;
      // Driving kiln-brass bass ostinato
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(phase >= 3 ? 520 : (phase === 2 ? 410 : 320), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      osc.connect(lp).connect(g).connect(this._bossGain);
      osc.start(t);
      osc.stop(t + 0.26);

      // Rhythmic clay-kettle kick / anvil accent on downbeats
      if (stepIdx % 2 === 0) {
        const kick = ctx.createOscillator();
        const kg = ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(stepIdx % 4 === 0 ? 115 : 88, t);
        kick.frequency.exponentialRampToValueAtTime(38, t + 0.14);
        kg.gain.setValueAtTime(0.36, t);
        kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        kick.connect(kg).connect(this._bossGain);
        kick.start(t);
        kick.stop(t + 0.17);
      }
      if (phase >= 2 && stepIdx % 4 === 2) {
        const anvil = ctx.createOscillator();
        const ag = ctx.createGain();
        anvil.type = 'triangle';
        anvil.frequency.setValueAtTime(phase >= 3 ? 880 : 660, t);
        ag.gain.setValueAtTime(0.14, t);
        ag.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        anvil.connect(ag).connect(this._bossGain);
        anvil.start(t);
        anvil.stop(t + 0.14);
      }
    } catch {
      // Ignore shutdown races
    }
  }

  playVictoryFanfare() {
    const ctx = this.audio?.ctx;
    if (!ctx || ctx.state !== 'running' || this.audio?.muted || this.musicVolume <= 0) return;
    if (!this._ensureGraph(ctx)) return;
    try {
      const t0 = ctx.currentTime;
      VICTORY_FANFARE.forEach((freq, idx) => {
        const start = t0 + idx * 0.12;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.22 * this.musicVolume, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 1.15);
        osc.connect(g).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 1.2);
      });
    } catch {
      // Ignore shutdown races
    }
  }

  update(dt, distToPortal, nearestTrap = null, bossPhase = 0) {
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.25, dt)) : 0;
    const muted = Boolean(this.audio?.muted);

    const bossActive = Number(bossPhase) > 0;
    const bossTarget = (this.paused || muted || this.musicVolume <= 0 || !bossActive)
      ? 0
      : (bossPhase >= 3 ? 0.34 : (bossPhase === 2 ? 0.29 : 0.24)) * this.musicVolume;
    this._bossGainVal += (bossTarget - this._bossGainVal) * (1 - Math.exp(-3.6 * step));
    if (this._bossGainVal < 0.001 && bossTarget === 0) this._bossGainVal = 0;

    const rawProx = smoothstep01(distToPortal, NEAR_DIST, FAR_DIST);
    const target = (this.paused || muted || this.musicVolume <= 0 || bossActive) ? 0 : rawProx * this.musicVolume;
    this._proximity = rawProx;

    const k = 1 - Math.exp(-3.4 * step);
    this._currentGain += (target - this._currentGain) * k;
    if (this._currentGain < 0.002 && target === 0) this._currentGain = 0;

    // Subtle active-trap proximity tension cue (ducks gently beneath portal music)
    const rawTrap = nearestTrap && Number.isFinite(nearestTrap.dist)
      ? smoothstep01(nearestTrap.dist, NEAR_TRAP, FAR_TRAP)
      : 0;
    const trapTarget = (this.paused || muted || this.musicVolume <= 0 || bossActive)
      ? 0
      : rawTrap * (1 - rawProx * 0.55) * 0.26 * this.musicVolume;
    this._trapGainVal += (trapTarget - this._trapGainVal) * (1 - Math.exp(-4.2 * step));
    if (this._trapGainVal < 0.001 && trapTarget === 0) this._trapGainVal = 0;

    // Quiet warm D-Dorian exploration underscore (crossfades smoothly down for portal/trap/boss cues)
    const exploreDuck = bossActive ? 0.0 : Math.max(0.20, 1 - rawProx * 0.78 - rawTrap * 0.35);
    const exploreTarget = (this.paused || muted || this.musicVolume <= 0)
      ? 0
      : exploreDuck * 0.16 * this.musicVolume;
    this._exploreGainVal += (exploreTarget - this._exploreGainVal) * (1 - Math.exp(-2.8 * step));
    if (this._exploreGainVal < 0.001 && exploreTarget === 0) this._exploreGainVal = 0;

    const ctx = this.audio?.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this._currentGain <= 0.002 && this._trapGainVal <= 0.002 && this._exploreGainVal <= 0.002 && this._bossGainVal <= 0.002 && !this._masterGain) return;

    if (!this._ensureGraph(ctx)) return;

    try {
      this._masterGain.gain.setTargetAtTime(this._currentGain * 0.24, ctx.currentTime, 0.08);
      this._trapGain.gain.setTargetAtTime(this._trapGainVal * 0.55, ctx.currentTime, 0.08);
      this._exploreGain.gain.setTargetAtTime(this._exploreGainVal * 0.65, ctx.currentTime, 0.12);
      if (this._bossGain) this._bossGain.gain.setTargetAtTime(this._bossGainVal * 0.75, ctx.currentTime, 0.10);
    } catch {
      return;
    }

    if (this.paused || muted) return;

    if (this._bossGainVal > 0.008) {
      this._bossTimer -= step;
      if (this._bossTimer <= 0) {
        this._bossTimer = bossPhase >= 3 ? 0.24 : (bossPhase === 2 ? 0.29 : 0.34);
        const note = BOSS_OSTINATO[this._bossIdx % BOSS_OSTINATO.length];
        this._playBossPulse(ctx, note, bossPhase, this._bossIdx);
        this._bossIdx++;
      }
    }

    if (this._exploreGainVal > 0.008) {
      this._exploreTimer -= step;
      if (this._exploreTimer <= 0) {
        this._exploreTimer = 0.62;
        const note = EXPLORE_NOTES[this._exploreIdx % EXPLORE_NOTES.length];
        this._exploreIdx++;
        this._playExplorePulse(ctx, note);
      }
    }

    if (this._currentGain > 0.01) {
      this._stepTimer -= step;
      if (this._stepTimer <= 0) {
        this._stepTimer = 0.42;
        const pattern = [0, 2, 4, 3, 5, 4, 7, 6];
        const note = ARP_NOTES[pattern[this._arpIdx % pattern.length]];
        this._arpIdx++;
        this._playCelesta(ctx, note);
      }

      this._chimeTimer -= step;
      if (this._chimeTimer <= 0) {
        this._chimeTimer = 2.6 + Math.random() * 1.4;
        const chime = CHIME_NOTES[Math.floor(Math.random() * CHIME_NOTES.length)];
        this._playChime(ctx, chime);
      }
    }

    if (this._trapGainVal > 0.008) {
      this._trapTimer -= step;
      if (this._trapTimer <= 0) {
        const isPentagram = nearestTrap?.type === 'pentagram';
        const isGoo = nearestTrap?.type === 'goo';
        this._trapTimer = isPentagram ? 0.92 : (isGoo ? 0.72 : 0.48);
        this._playTrapCue(ctx, nearestTrap?.type || 'spikes');
      }
    }
  }

  dispose() {
    for (const osc of this._droneOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this._droneOscs.length = 0;
    if (this._masterGain) {
      try {
        this._masterGain.disconnect();
      } catch {
        // Ignore
      }
      this._masterGain = null;
    }
    if (this._trapGain) {
      try {
        this._trapGain.disconnect();
      } catch {
        // Ignore
      }
      this._trapGain = null;
    }
    if (this._exploreGain) {
      try {
        this._exploreGain.disconnect();
      } catch {
        // Ignore
      }
      this._exploreGain = null;
    }
    if (this._bossGain) {
      try {
        this._bossGain.disconnect();
      } catch {
        // Ignore
      }
      this._bossGain = null;
    }
    this._ctxRef = null;
  }
}
