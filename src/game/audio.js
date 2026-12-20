/**
 * Procedural Web Audio Claymation sound engine.
 * Warm tactile cork pops, ceramic clay shatters, crackling fuses, coins, traps,
 * heals, crafting, wall bounces, distinct potion blasts, and tectonic room collapses.
 */
export class ClayAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.sfxVolume = 0.85;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(m) {
    this.muted = Boolean(m);
  }

  setSfxVolume(v) {
    const num = Number(v);
    this.sfxVolume = Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 0;
  }

  _ready() {
    return !this.muted && this.sfxVolume > 0 && this.ctx && this.ctx.state === 'running';
  }

  _v(level) {
    return Math.max(0.0002, level * this.sfxVolume);
  }

  _noiseBuffer(dur = 0.35) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  playThrow() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(540, t + 0.08);
    g.gain.setValueAtTime(this._v(0.14), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  playDash() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.18);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(420, t);
    filt.frequency.exponentialRampToValueAtTime(1400, t + 0.15);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this._v(0.12), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(filt).connect(g).connect(this.ctx.destination);
    src.start(t);
  }

  playExplosion(power = 1.0) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135 * Math.min(1.2, power), t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.34 * power);
    og.gain.setValueAtTime(this._v(Math.min(0.42, 0.28 * power)), t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.38 * power);
    osc.connect(og).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.40 * power);

    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.42 * power);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(1400, t);
    filt.frequency.exponentialRampToValueAtTime(160, t + 0.38 * power);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(this._v(Math.min(0.32, 0.22 * power)), t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.42 * power);
    src.connect(filt).connect(ng).connect(this.ctx.destination);
    src.start(t);
  }

  playRoomCollapse() {
    if (!this._ready()) return;
    this.playExplosion(1.6);
    setTimeout(() => this.playExplosion(1.35), 140);
    setTimeout(() => this.playExplosion(1.5), 320);
  }

  playUrnBreak() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      const f = 520 + i * 240 + Math.random() * 140;
      osc.frequency.setValueAtTime(f, t + i * 0.025);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + i * 0.025 + 0.07);
      g.gain.setValueAtTime(this._v(0.05), t + i * 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.025 + 0.08);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t + i * 0.025);
      osc.stop(t + i * 0.025 + 0.09);
    }
  }

  playChestOpen() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const notes = [440, 554, 659, 880];
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t + i * 0.055);
      g.gain.setValueAtTime(this._v(0.09), t + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.22);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.24);
    });
  }

  playCoin() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(988, t);
    osc.frequency.setValueAtTime(1319, t + 0.045);
    g.gain.setValueAtTime(this._v(0.08), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  playGoblinSqueal() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340 + Math.random() * 90, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.16);
    g.gain.setValueAtTime(this._v(0.06), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  playHeal() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      const start = t + i * 0.06;
      const osc = this.ctx.createOscillator();
      const shimmer = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      shimmer.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      shimmer.frequency.setValueAtTime(f * 2, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(this._v(0.085), start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.32, start);
      osc.connect(g).connect(this.ctx.destination);
      shimmer.connect(sg).connect(g);
      osc.start(start);
      shimmer.start(start);
      osc.stop(start + 0.36);
      shimmer.stop(start + 0.36);
    });
  }

  playChestClasp() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const thunk = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thunk.type = 'sine';
    thunk.frequency.setValueAtTime(175, t);
    thunk.frequency.exponentialRampToValueAtTime(72, t + 0.085);
    tg.gain.setValueAtTime(this._v(0.16), t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.10);
    thunk.connect(tg).connect(this.ctx.destination);
    thunk.start(t);
    thunk.stop(t + 0.11);

    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.06);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(2200, t + 0.03);
    filt.Q.setValueAtTime(3.2, t + 0.03);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(this._v(0.11), t + 0.03);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    src.connect(filt).connect(ng).connect(this.ctx.destination);
    src.start(t + 0.03);

    const ping = this.ctx.createOscillator();
    const pg = this.ctx.createGain();
    ping.type = 'triangle';
    ping.frequency.setValueAtTime(1480, t + 0.032);
    ping.frequency.exponentialRampToValueAtTime(920, t + 0.075);
    pg.gain.setValueAtTime(this._v(0.055), t + 0.032);
    pg.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    ping.connect(pg).connect(this.ctx.destination);
    ping.start(t + 0.032);
    ping.stop(t + 0.09);
  }

  playTrapClick() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1120, t);
    osc.frequency.exponentialRampToValueAtTime(360, t + 0.035);
    g.gain.setValueAtTime(this._v(0.08), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.05);

    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.03);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.setValueAtTime(1900, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(this._v(0.07), t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    src.connect(filt).connect(ng).connect(this.ctx.destination);
    src.start(t);
  }

  playTrapSnap() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(210, t);
    thud.frequency.exponentialRampToValueAtTime(52, t + 0.14);
    tg.gain.setValueAtTime(this._v(0.24), t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    thud.connect(tg).connect(this.ctx.destination);
    thud.start(t);
    thud.stop(t + 0.17);

    const clang = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    clang.type = 'sawtooth';
    clang.frequency.setValueAtTime(760, t);
    clang.frequency.exponentialRampToValueAtTime(290, t + 0.11);
    const cfilt = this.ctx.createBiquadFilter();
    cfilt.type = 'bandpass';
    cfilt.frequency.setValueAtTime(1350, t);
    cfilt.Q.setValueAtTime(4.0, t);
    cg.gain.setValueAtTime(this._v(0.14), t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    clang.connect(cfilt).connect(cg).connect(this.ctx.destination);
    clang.start(t);
    clang.stop(t + 0.14);

    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.09);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(2400, t);
    filt.frequency.exponentialRampToValueAtTime(700, t + 0.08);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(this._v(0.16), t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    src.connect(filt).connect(ng).connect(this.ctx.destination);
    src.start(t);
  }

  playFlameJet() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.46);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(260, t);
    filt.frequency.exponentialRampToValueAtTime(1150, t + 0.12);
    filt.frequency.exponentialRampToValueAtTime(320, t + 0.44);
    filt.Q.setValueAtTime(1.1, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(this._v(0.20), t + 0.06);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
    src.connect(filt).connect(ng).connect(this.ctx.destination);
    src.start(t);

    const roar = this.ctx.createOscillator();
    const rg = this.ctx.createGain();
    roar.type = 'sawtooth';
    roar.frequency.setValueAtTime(84, t);
    roar.frequency.exponentialRampToValueAtTime(52, t + 0.42);
    const rfilt = this.ctx.createBiquadFilter();
    rfilt.type = 'lowpass';
    rfilt.frequency.setValueAtTime(240, t);
    rg.gain.setValueAtTime(0.0001, t);
    rg.gain.linearRampToValueAtTime(this._v(0.11), t + 0.07);
    rg.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
    roar.connect(rfilt).connect(rg).connect(this.ctx.destination);
    roar.start(t);
    roar.stop(t + 0.45);
  }

  playGooSquelch() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const start = t + i * 0.065;
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const base = i === 0 ? 150 : 210;
      osc.frequency.setValueAtTime(base, start);
      osc.frequency.exponentialRampToValueAtTime(base * 2.2, start + 0.045);
      osc.frequency.exponentialRampToValueAtTime(base * 0.85, start + 0.095);
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(380 + i * 160, start);
      filt.frequency.exponentialRampToValueAtTime(880 + i * 140, start + 0.075);
      filt.Q.setValueAtTime(4.2, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(this._v(0.11), start + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.11);
      osc.connect(filt).connect(g).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.12);
    }
  }

  playThiefSteal() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const notes = [587.33, 987.77];
    notes.forEach((f, i) => {
      const start = t + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * 0.92, start);
      osc.frequency.exponentialRampToValueAtTime(f * 1.18, start + 0.05);
      g.gain.setValueAtTime(this._v(0.11), start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.095);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.11);
    });
  }

  playUiClick() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(210, t + 0.048);
    g.gain.setValueAtTime(this._v(0.075), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.058);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  // ---------- Round 2 Trap, Potion & Alchemy SFX ----------

  playPentagramTrap() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    // Eerie rising tritone chord + arcane bell
    const freqs = [146.83, 207.65, 293.66];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = idx === 1 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.88, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, t + 0.42);
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(f * 2.4, t);
      filt.Q.setValueAtTime(3.0, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(this._v(0.11), t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
      osc.connect(filt).connect(g).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.65);
    });
  }

  playTrapDisarm() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    [680, 920, 1240].forEach((f, i) => {
      const start = t + i * 0.05;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, start + 0.055);
      g.gain.setValueAtTime(this._v(0.095), start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.08);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.09);
    });
  }

  playGooCrust() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.32);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(2200, t);
    filt.frequency.exponentialRampToValueAtTime(900, t + 0.30);
    filt.Q.setValueAtTime(2.0, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(this._v(0.15), t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    src.connect(filt).connect(ng).connect(this.ctx.destination);
    src.start(t);

    [420, 610].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, t + 0.08 + i * 0.055);
      osc.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.14 + i * 0.055);
      g.gain.setValueAtTime(this._v(0.045), t + 0.08 + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15 + i * 0.055);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t + 0.08 + i * 0.055);
      osc.stop(t + 0.16 + i * 0.055);
    });
  }

  playPotionBounce(isFloor = false) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    if (isFloor) {
      const base = 420 + Math.random() * 90;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.24, t + 0.038);
      g.gain.setValueAtTime(this._v(0.06), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.075);
    } else {
      const base = 690 + Math.random() * 140;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.32, t + 0.045);
      g.gain.setValueAtTime(this._v(0.10), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.095);
    }
  }

  playEmberBlast() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.28);
    g.gain.setValueAtTime(this._v(0.24), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.32);

    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.32);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1250, t);
    filt.frequency.exponentialRampToValueAtTime(280, t + 0.30);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(this._v(0.20), t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    src.connect(filt).connect(ng).connect(this.ctx.destination);
    src.start(t);
  }

  playClusterPop() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    [0, 0.065, 0.13].forEach((off, i) => {
      const start = t + off;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const f = 320 + i * 115;
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(85, start + 0.12);
      g.gain.setValueAtTime(this._v(0.16), start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.14);
    });
  }

  playBreachBoom() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    // Heavy seismic sub-bass drop
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, t);
    sub.frequency.exponentialRampToValueAtTime(22, t + 0.56);
    sg.gain.setValueAtTime(this._v(0.38), t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.60);
    sub.connect(sg).connect(this.ctx.destination);
    sub.start(t);
    sub.stop(t + 0.62);

    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.60);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(1100, t);
    filt.frequency.exponentialRampToValueAtTime(110, t + 0.56);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(this._v(0.28), t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.60);
    src.connect(filt).connect(ng).connect(this.ctx.destination);
    src.start(t);
  }

  playGasHiss() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.55);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(2600, t);
    filt.frequency.exponentialRampToValueAtTime(950, t + 0.52);
    filt.Q.setValueAtTime(1.6, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(this._v(0.18), t + 0.04);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.54);
    src.connect(filt).connect(ng).connect(this.ctx.destination);
    src.start(t);
  }

  playGasIgnite() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    // Explosive sudden fireball swell
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.52);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(360, t);
    filt.frequency.exponentialRampToValueAtTime(1850, t + 0.09);
    filt.frequency.exponentialRampToValueAtTime(220, t + 0.50);
    filt.Q.setValueAtTime(0.9, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(this._v(0.28), t + 0.045);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
    src.connect(filt).connect(ng).connect(this.ctx.destination);
    src.start(t);

    const boom = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    boom.type = 'sawtooth';
    boom.frequency.setValueAtTime(130, t);
    boom.frequency.exponentialRampToValueAtTime(32, t + 0.38);
    const bf = this.ctx.createBiquadFilter();
    bf.type = 'lowpass';
    bf.frequency.setValueAtTime(320, t);
    bg.gain.setValueAtTime(this._v(0.20), t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.40);
    boom.connect(bf).connect(bg).connect(this.ctx.destination);
    boom.start(t);
    boom.stop(t + 0.42);
  }

  playPotionCooldownDenied() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    [0, 0.075].forEach((off) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(185, t + off);
      osc.frequency.exponentialRampToValueAtTime(115, t + off + 0.05);
      g.gain.setValueAtTime(this._v(0.11), t + off);
      g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.06);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t + off);
      osc.stop(t + off + 0.07);
    });
  }

  playChargeBypass() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    [880, 1320].forEach((f, i) => {
      const start = t + i * 0.04;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(this._v(0.095), start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  playCraft() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    // Bubbling fizz
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.24);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(600, t);
    filt.frequency.exponentialRampToValueAtTime(2100, t + 0.22);
    filt.Q.setValueAtTime(3.0, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(this._v(0.10), t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    src.connect(filt).connect(ng).connect(this.ctx.destination);
    src.start(t);

    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const start = t + 0.08 + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(this._v(0.10), start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }

  playReagentPickup() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    [783.99, 1174.66].forEach((f, i) => {
      const start = t + i * 0.048;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(this._v(0.095), start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.17);
    });
  }
}
