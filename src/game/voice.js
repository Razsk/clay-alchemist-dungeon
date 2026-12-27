/**
 * Voice synthesis manager with strictly distinct male OS voice assignment,
 * quality ranking, natural non-chipmunk pitch/rate profiles, deterministic
 * per-speaker pitch jitter, and a warm harmonically-shaped male glottal PeriodicWave
 * + 3-formant (F1/F2/F3) Web Audio fallback with phrase intonation contours.
 */
const FEMALE_VOICE_RE = /zira|hazel|susan|catherine|linda|aria|jenny|sonia|libby|clara|natasha|samantha|victoria|karen|moira|tessa|fiona|veena|ava|allison|heera|kalpana|emily|mia|sara|female/i;
const MALE_VOICE_RE = /george|david|mark|james|richard|daniel|ryan|guy|christopher|eric|andrew|brian|liam|william|sean|oliver|arthur|thomas|ravi|prabhat|connor|mitchell|steffan|male/i;

const VOICE_PROFILES = {
  narrator: {
    pitch: 0.94, rate: 0.94, baseFreq: 132, jitter: 20, stepMs: 112,
    f1: 340, f2: 1080, f3: 2450, vibRate: 4.2, vibDepth: 3.2, breath: 0.03, lpFreq: 2650,
    preferRe: /en[-_]GB/i, nameRe: /george|daniel|oliver|arthur|thomas/i,
    sampleLine: 'Welcome back to the terracotta kiln, young alchemist.',
  },
  alchemist: {
    pitch: 0.90, rate: 0.98, baseFreq: 152, jitter: 32, stepMs: 96,
    f1: 420, f2: 1380, f3: 2650, vibRate: 5.5, vibDepth: 5.5, breath: 0.04, lpFreq: 2900,
    preferRe: /en[-_](GB|US|IE|AU)/i, nameRe: /ryan|guy|daniel|william|andrew|mark/i,
    sampleLine: 'Careful with that breach flask — freshly brewed and very opinionated!',
  },
  goblin: {
    pitch: 1.24, rate: 1.12, baseFreq: 225, jitter: 52, stepMs: 78,
    f1: 580, f2: 1850, f3: 2880, vibRate: 9.0, vibDepth: 11, breath: 0.06, lpFreq: 3200,
    preferRe: /en/i, nameRe: /mark|david|brian|connor|mitchell/i,
    sampleLine: 'Hey! Keep your boots off our shiny clay pots!',
  },
  bomber: {
    pitch: 1.36, rate: 1.18, baseFreq: 248, jitter: 66, stepMs: 68,
    f1: 640, f2: 2080, f3: 3050, vibRate: 12.2, vibDepth: 15, breath: 0.05, lpFreq: 3400,
    preferRe: /en/i, nameRe: /steffan|ryan|liam|christopher|eric/i,
    sampleLine: 'Fuse is lit, fuse is lit — everybody duck!',
  },
  brute: {
    pitch: 0.68, rate: 0.86, baseFreq: 86, jitter: 14, stepMs: 130,
    f1: 230, f2: 760, f3: 1980, vibRate: 3.1, vibDepth: 3.6, breath: 0.11, lpFreq: 2150,
    preferRe: /en/i, nameRe: /eric|christopher|james|richard|sean/i,
    sampleLine: 'Big keg coming through. Move little hat-man.',
  },
  thief: {
    pitch: 1.16, rate: 1.20, baseFreq: 204, jitter: 46, stepMs: 64,
    f1: 520, f2: 1720, f3: 2780, vibRate: 7.4, vibDepth: 7.5, breath: 0.18, lpFreq: 3100,
    preferRe: /en/i, nameRe: /liam|brian|andrew|ravi|prabhat/i,
    sampleLine: 'Dropped a coin? Shame if someone pocketed it!',
  },
  king: {
    pitch: 0.74, rate: 0.92, baseFreq: 102, jitter: 22, stepMs: 118,
    f1: 285, f2: 920, f3: 2220, vibRate: 4.8, vibDepth: 5.0, breath: 0.09, lpFreq: 2400,
    preferRe: /en[-_]GB/i, nameRe: /george|arthur|richard|james|christopher/i,
    sampleLine: 'Bow before Kiln-King Krag! Your golden teapot is MY throne now!',
  },
};

const PROFILE_ORDER = ['alchemist', 'goblin', 'bomber', 'brute', 'thief', 'king', 'narrator'];

const STUDIO_CLIP_MANIFESTS = {
  alchemist: 'audio/voices/alchemist/manifest.json',
  goblin: 'audio/voices/goblin/manifest.json',
  bomber: 'audio/voices/bomber/manifest.json',
  brute: 'audio/voices/brute/manifest.json',
  thief: 'audio/voices/thief/manifest.json',
  king: 'audio/voices/king/manifest.json',
  narrator: 'audio/voices/narrator/manifest.json',
};

function normalizeClipText(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[\u2019\u2018]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2014\u2013\u2026]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveAssetUrl(relPath) {
  const base = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || './';
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  const cleanRel = String(relPath || '').replace(/^\/+/, '');
  return `${cleanBase}${cleanRel}`;
}

function scoreVoiceQuality(v) {
  let score = 0;
  const name = v?.name || '';
  const lang = v?.lang || '';
  if (/online\s*\(natural\)/i.test(name)) score += 50;
  else if (/neural/i.test(name)) score += 40;
  else if (/google/i.test(name)) score += 30;
  else if (/microsoft/i.test(name)) score += 12;
  if (/en[-_]GB/i.test(lang)) score += 6;
  else if (/en[-_]US/i.test(lang)) score += 4;
  else if (/^en/i.test(lang)) score += 2;
  if (MALE_VOICE_RE.test(name)) score += 8;
  return score;
}

function hashSpeakerId(id) {
  const s = String(id);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

export class VoiceManager {
  constructor(audio) {
    this.audio = audio;
    this.enabled = true;
    this.volume = 0.85;

    this._active = false;
    this._activePriority = -Infinity;
    this._activeToken = 0;
    this._activeOnEnd = null;
    this._fallbackTimer = null;
    this._ttsProbeTimer = null;
    this._mumbleTimers = [];

    this._synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
    this._voiceByProfile = {};
    this._selectedVoice = null;
    this._availableMaleVoices = [];
    this._noiseBuf = null;
    this._glottalWave = null;
    this._glottalCtx = null;
    this._clipBanks = {};
    this._activeAudio = null;
    this._initVoices();
    this._loadClipManifests();
  }

  _loadClipManifests() {
    if (typeof fetch !== 'function') return;
    for (const [role, relPath] of Object.entries(STUDIO_CLIP_MANIFESTS)) {
      const url = resolveAssetUrl(relPath);
      fetch(url)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && data.clips) {
            this._clipBanks[role] = data;
          }
        })
        .catch(() => {
          // Graceful fallback to OS TTS / mumble if manifest is absent
        });
    }
  }

  _findStudioClip(roleKey, cleanText, clipKey) {
    const bank = this._clipBanks[roleKey];
    if (!bank || !bank.clips) return null;
    if (clipKey && bank.clips[clipKey]) {
      return bank.clips[clipKey];
    }
    if (bank.by_text) {
      const norm = normalizeClipText(cleanText);
      const matchedKey = bank.by_text[norm];
      if (matchedKey && bank.clips[matchedKey]) {
        return bank.clips[matchedKey];
      }
    }
    return null;
  }

  _initVoices() {
    if (!this._synth) return;
    const pick = () => {
      try {
        const rawVoices = this._synth.getVoices() || [];
        if (!rawVoices.length) return;

        const english = rawVoices.filter((v) => /^en([-_]|$)/i.test(v.lang));
        const basePool = english.length ? english : rawVoices;

        // Strictly filter out known female voices for our male clay cast
        const nonFemale = basePool.filter((v) => !FEMALE_VOICE_RE.test(v.name || ''));
        const malePreferred = nonFemale.filter((v) => MALE_VOICE_RE.test(v.name || ''));
        const malePool = (malePreferred.length ? malePreferred : (nonFemale.length ? nonFemale : basePool))
          .slice()
          .sort((a, b) => scoreVoiceQuality(b) - scoreVoiceQuality(a));

        this._availableMaleVoices = malePool.map((v) => v.name);

        const used = new Set();
        const assigned = {};

        // Pass 1: assign highest-ranked unique male voice matching role preference
        for (const role of PROFILE_ORDER) {
          const spec = VOICE_PROFILES[role];
          const match =
            malePool.find((v) => !used.has(v.name) && spec.preferRe.test(v.lang) && spec.nameRe.test(v.name)) ||
            malePool.find((v) => !used.has(v.name) && spec.nameRe.test(v.name)) ||
            malePool.find((v) => !used.has(v.name) && spec.preferRe.test(v.lang));
          if (match) {
            assigned[role] = match;
            used.add(match.name);
          }
        }

        // Pass 2: fill remaining profiles uniquely first, then round-robin (keeping alchemist != goblin if >=2 voices)
        let rr = 0;
        for (const role of PROFILE_ORDER) {
          if (assigned[role]) continue;
          const unused = malePool.find((v) => !used.has(v.name));
          if (unused) {
            assigned[role] = unused;
            used.add(unused.name);
          } else {
            let pickVoice = malePool[rr % malePool.length];
            if (
              malePool.length >= 2 &&
              (role === 'goblin' || role === 'bomber' || role === 'brute' || role === 'thief') &&
              assigned.alchemist &&
              pickVoice.name === assigned.alchemist.name
            ) {
              rr++;
              pickVoice = malePool[rr % malePool.length];
            }
            assigned[role] = pickVoice;
            rr++;
          }
        }

        this._voiceByProfile = assigned;
        this._selectedVoice = assigned.narrator || malePool[0];
      } catch {
        this._voiceByProfile = {};
        this._selectedVoice = null;
        this._availableMaleVoices = [];
      }
    };
    pick();
    if (typeof this._synth.addEventListener === 'function') {
      this._synth.addEventListener('voiceschanged', pick);
    } else if ('onvoiceschanged' in this._synth) {
      const prev = this._synth.onvoiceschanged;
      this._synth.onvoiceschanged = () => {
        if (typeof prev === 'function') prev();
        pick();
      };
    }
  }

  setEnabled(bool) {
    this.enabled = Boolean(bool);
    if (!this.enabled) this.stop();
  }

  setVolume(v) {
    const num = Number(v);
    this.volume = Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 0;
    if (this._activeAudio) {
      try {
        this._activeAudio.volume = this.volume;
      } catch {
        // Ignore audio element volume errors
      }
    }
  }

  isSpeaking() {
    return this._active;
  }

  getVoiceAssignments() {
    const out = {};
    for (const role of PROFILE_ORDER) {
      out[role] = this._voiceByProfile[role]?.name || null;
    }
    return out;
  }

  getAvailableMaleVoices() {
    return this._availableMaleVoices.slice();
  }

  previewVoice(role = 'alchemist') {
    const key = VOICE_PROFILES[role] ? role : 'alchemist';
    const line = VOICE_PROFILES[key].sampleLine;
    return this.speak(line, key, { priority: 5, clipKey: STUDIO_CLIP_MANIFESTS[key] ? 'sample' : null });
  }

  _clearTimers() {
    if (this._fallbackTimer !== null) {
      clearTimeout(this._fallbackTimer);
      this._fallbackTimer = null;
    }
    if (this._ttsProbeTimer !== null) {
      clearTimeout(this._ttsProbeTimer);
      this._ttsProbeTimer = null;
    }
    if (this._mumbleTimers.length) {
      for (let i = 0; i < this._mumbleTimers.length; i++) {
        clearTimeout(this._mumbleTimers[i]);
      }
      this._mumbleTimers.length = 0;
    }
  }

  stop() {
    this._activeToken++;
    this._clearTimers();
    this._active = false;
    this._activePriority = -Infinity;
    this._activeOnEnd = null;
    if (this._activeAudio) {
      try {
        this._activeAudio.onended = null;
        this._activeAudio.onerror = null;
        this._activeAudio.pause();
        this._activeAudio.currentTime = 0;
      } catch {
        // Ignore media stop quirks
      }
      this._activeAudio = null;
    }
    if (this._synth) {
      try {
        this._synth.cancel();
      } catch {
        // Ignore browser cancel quirks
      }
    }
  }

  speak(text, profile = 'narrator', opts = {}) {
    const cleanText = String(text || '').trim();
    const onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : null;
    const priority = Number.isFinite(opts.priority) ? opts.priority : 1;

    if (!cleanText || !this.enabled || this.volume <= 0) {
      if (onEnd) setTimeout(onEnd, 0);
      return false;
    }

    if (this._active && priority < this._activePriority) {
      return false;
    }

    if (this._active) {
      this.stop();
    }

    const roleKey = VOICE_PROFILES[profile] ? profile : 'narrator';
    const spec = VOICE_PROFILES[roleKey];
    const speakerJitter = opts.speakerId != null ? hashSpeakerId(opts.speakerId) * 0.08 : 0;
    const token = ++this._activeToken;
    this._active = true;
    this._activePriority = priority;
    this._activeOnEnd = onEnd;

    const finish = () => {
      if (token !== this._activeToken) return;
      this._clearTimers();
      this._active = false;
      this._activePriority = -Infinity;
      const cb = this._activeOnEnd;
      this._activeOnEnd = null;
      if (cb) cb();
    };

    const fallbackMs = Math.max(1800, cleanText.length * 55);
    this._fallbackTimer = setTimeout(finish, fallbackMs);

    if (this.audio?.muted) {
      return true;
    }

    let ttsStarted = false;
    let mumbleStarted = false;

    const startMumble = () => {
      if (mumbleStarted || token !== this._activeToken) return;
      mumbleStarted = true;
      this._playMumble(cleanText, spec, token, speakerJitter);
    };

    const startFallbackTts = () => {
      if (token !== this._activeToken) return;
      if (this._synth && typeof SpeechSynthesisUtterance !== 'undefined') {
        try {
          const utter = new SpeechSynthesisUtterance(cleanText);
          const chosenVoice = this._voiceByProfile[roleKey] || this._selectedVoice;
          utter.pitch = Math.max(0.55, Math.min(1.65, spec.pitch + speakerJitter));
          utter.rate = spec.rate;
          utter.volume = Math.max(0, Math.min(1, this.volume));
          utter.lang = chosenVoice?.lang || 'en-US';
          if (chosenVoice) utter.voice = chosenVoice;

          utter.onstart = () => {
            if (token !== this._activeToken) return;
            ttsStarted = true;
            if (this._ttsProbeTimer !== null) {
              clearTimeout(this._ttsProbeTimer);
              this._ttsProbeTimer = null;
            }
          };
          utter.onend = () => finish();
          utter.onerror = () => {
            if (token !== this._activeToken) return;
            if (!ttsStarted) startMumble();
          };

          this._synth.speak(utter);

          this._ttsProbeTimer = setTimeout(() => {
            this._ttsProbeTimer = null;
            if (token === this._activeToken && !ttsStarted) {
              startMumble();
            }
          }, 170);
        } catch {
          startMumble();
        }
      } else {
        startMumble();
      }
    };

    // Prefer pre-rendered VoiceStudio audio clips when available for this role
    const studioClip = this._findStudioClip(roleKey, cleanText, opts.clipKey);
    if (studioClip && typeof Audio !== 'undefined') {
      try {
        if (studioClip.duration_s && this._fallbackTimer !== null) {
          clearTimeout(this._fallbackTimer);
          this._fallbackTimer = setTimeout(finish, Math.max(2200, Math.ceil(studioClip.duration_s * 1000) + 1800));
        }
        const audioEl = new Audio(resolveAssetUrl(studioClip.url));
        audioEl.volume = Math.max(0, Math.min(1, this.volume));
        this._activeAudio = audioEl;

        let clipFailed = false;
        const onClipFailure = () => {
          if (clipFailed || token !== this._activeToken) return;
          clipFailed = true;
          if (this._activeAudio === audioEl) this._activeAudio = null;
          startFallbackTts();
        };

        audioEl.onended = () => {
          if (this._activeAudio === audioEl) this._activeAudio = null;
          finish();
        };
        audioEl.onerror = onClipFailure;

        const playPromise = audioEl.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(onClipFailure);
        }
        return true;
      } catch {
        // Fall through to OS TTS / mumble
      }
    }

    startFallbackTts();
    return true;
  }

  _getGlottalWave(ctx) {
    if (this._glottalWave && this._glottalCtx === ctx) return this._glottalWave;
    try {
      // Warm male glottal pulse harmonic roll-off (rich low harmonics, soft upper edge)
      const harmonics = 14;
      const real = new Float32Array(harmonics + 1);
      const imag = new Float32Array(harmonics + 1);
      for (let k = 1; k <= harmonics; k++) {
        imag[k] = Math.pow(1 / k, 1.18) * (k % 2 === 0 ? 0.72 : 1.0);
        real[k] = 0.08 / (k * k);
      }
      this._glottalWave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });
      this._glottalCtx = ctx;
      return this._glottalWave;
    } catch {
      return null;
    }
  }

  _getNoiseBuffer(ctx) {
    if (this._noiseBuf && this._noiseBuf.sampleRate === ctx.sampleRate) return this._noiseBuf;
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.14));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._noiseBuf = buf;
    return buf;
  }

  _playMumble(text, spec, token, speakerJitter = 0) {
    const ctx = this.audio?.ctx;
    if (!ctx || this.audio?.muted || ctx.state !== 'running' || !this.enabled) return;

    const matches = text.match(/[aeiouyAEIOUY]+/g);
    const syllables = Math.max(3, Math.min(14, matches ? matches.length : Math.ceil(text.length / 4)));
    const gainScale = Math.max(0.02, this.volume * 0.095);
    const contourType = text.includes('?') ? 'question' : (text.includes('!') ? 'exclaim' : 'statement');

    for (let i = 0; i < syllables; i++) {
      const progress = syllables > 1 ? i / (syllables - 1) : 1;
      const delay = i * spec.stepMs + Math.floor(Math.random() * 14);
      const timerId = setTimeout(() => {
        if (token !== this._activeToken || !this.enabled || this.audio?.muted || ctx.state !== 'running') return;
        this._emitSyllable(ctx, spec, gainScale, progress, contourType, speakerJitter);
      }, delay);
      this._mumbleTimers.push(timerId);
    }
  }

  _emitSyllable(ctx, spec, gainScale, progress, contourType, speakerJitter = 0) {
    try {
      const t = ctx.currentTime;
      const isLast = progress >= 0.99;
      const dur = (spec.stepMs / 1000) * (isLast ? 1.12 : 0.78);
      const pitchMult = 1 + speakerJitter * 0.85;

      // Phrase intonation contour
      let contour = 1.0;
      if (contourType === 'question') {
        contour = 0.94 + Math.pow(progress, 1.4) * 0.24;
      } else if (contourType === 'exclaim') {
        contour = 1.08 + Math.sin(progress * Math.PI) * 0.14 - progress * 0.10;
      } else {
        contour = 1.04 - progress * 0.16;
      }

      const osc = ctx.createOscillator();
      const wave = this._getGlottalWave(ctx);
      if (wave) osc.setPeriodicWave(wave);
      else osc.type = 'sawtooth';

      const startFreq = Math.max(54, (spec.baseFreq + (Math.random() - 0.5) * spec.jitter) * pitchMult * contour);
      const endMult = contourType === 'question' && isLast ? 1.14 : (isLast ? 0.84 : 0.96 + Math.random() * 0.12);
      const endFreq = Math.max(52, startFreq * endMult);
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);

      // Natural vibrato LFO
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(spec.vibRate || 5, t);
      lfoGain.gain.setValueAtTime(spec.vibDepth || 4, t);
      lfo.connect(lfoGain).connect(osc.frequency);

      // 3-formant parallel filter bank (F1 + F2 + F3)
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(Math.max(180, spec.f1 * (0.9 + Math.random() * 0.22) * pitchMult), t);
      f1.Q.setValueAtTime(3.0, t);

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(Math.max(520, spec.f2 * (0.86 + Math.random() * 0.28) * pitchMult), t);
      f2.Q.setValueAtTime(4.2, t);

      const f3 = ctx.createBiquadFilter();
      f3.type = 'bandpass';
      f3.frequency.setValueAtTime(Math.max(1400, spec.f3 * (0.92 + Math.random() * 0.18)), t);
      f3.Q.setValueAtTime(5.0, t);

      const g1 = ctx.createGain(); g1.gain.setValueAtTime(0.68, t);
      const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.38, t);
      const g3 = ctx.createGain(); g3.gain.setValueAtTime(0.18, t);

      // Warm low-pass smoothing before output
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(spec.lpFreq || 2800, t);
      lp.Q.setValueAtTime(0.7, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(gainScale * (contourType === 'exclaim' ? 1.15 : 1.0), t + 0.016);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(f1).connect(g1).connect(lp);
      osc.connect(f2).connect(g2).connect(lp);
      osc.connect(f3).connect(g3).connect(lp);

      if (spec.breath > 0) {
        const noise = ctx.createBufferSource();
        noise.buffer = this._getNoiseBuffer(ctx);
        const nf = ctx.createBiquadFilter();
        nf.type = 'bandpass';
        nf.frequency.setValueAtTime(Math.max(900, spec.f2 * 0.92), t);
        nf.Q.setValueAtTime(2.0, t);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(spec.breath, t);
        noise.connect(nf).connect(ng).connect(lp);
        noise.start(t);
        noise.stop(t + dur + 0.012);
      }

      lp.connect(env).connect(ctx.destination);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + dur + 0.02);
      lfo.stop(t + dur + 0.02);
    } catch {
      // Safe no-op if audio context closes mid-speech
    }
  }
}
