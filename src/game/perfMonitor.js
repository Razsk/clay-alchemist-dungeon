/**
 * Zero-dependency, allocation-light performance monitor & diagnostic report builder.
 * Tracks rolling frame intervals, JS frame work times, per-phase breakdowns,
 * WebGL draw/memory stats, and triggers an actionable debug prompt on sustained issues.
 */

const WINDOW_SIZE = 120;
const PHASE_NAMES = ['dungeon', 'entities', 'effects', 'lighting', 'ui', 'render'];
const MAX_EVENTS = 12;

function round(val, digits = 1) {
  if (!Number.isFinite(val)) return 0;
  const f = 10 ** digits;
  return Math.round(val * f) / f;
}

function readShadowTypeName(type) {
  switch (type) {
    case 0: return 'BasicShadowMap';
    case 1: return 'PCFShadowMap';
    case 2: return 'PCFSoftShadowMap';
    case 3: return 'VSMShadowMap';
    default: return type != null ? String(type) : 'unknown';
  }
}

function readMemoryMB() {
  if (typeof performance === 'undefined' || !performance.memory) {
    return { heapUsedMB: null, heapLimitMB: null };
  }
  const m = performance.memory;
  const mb = 1024 * 1024;
  return {
    heapUsedMB: Number.isFinite(m.usedJSHeapSize) ? m.usedJSHeapSize / mb : null,
    heapLimitMB: Number.isFinite(m.jsHeapSizeLimit) ? m.jsHeapSizeLimit / mb : null,
  };
}

function computeStatsFromBuffer(buf, count, scratch) {
  if (count <= 0) {
    return { avg: 0, p95: 0, p99: 0, max: 0 };
  }
  let sum = 0;
  let max = 0;
  for (let i = 0; i < count; i++) {
    const v = buf[i];
    scratch[i] = v;
    sum += v;
    if (v > max) max = v;
  }
  const avg = sum / count;
  // Sort active slice in-place using native TypedArray sort on subarray
  const view = scratch.subarray(0, count);
  view.sort();
  const p95Idx = Math.min(count - 1, Math.floor(count * 0.95));
  const p99Idx = Math.min(count - 1, Math.floor(count * 0.99));
  return { avg, p95: view[p95Idx], p99: view[p99Idx], max };
}

export class PerfMonitor {
  constructor({
    renderer = null,
    canvas = null,
    getContextSnapshot = null,
    onIssueDetected = null,
    nowFn = null,
  } = {}) {
    this.renderer = renderer;
    this.canvas = canvas;
    this.getContextSnapshot = getContextSnapshot;
    this.onIssueDetected = onIssueDetected;
    this._now = nowFn || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));

    // Fixed-size typed-array ring buffers for zero per-frame allocations
    this.frameIntervals = new Float64Array(WINDOW_SIZE);
    this.workTimes = new Float64Array(WINDOW_SIZE);
    this.phaseBuffers = {};
    for (const name of PHASE_NAMES) {
      this.phaseBuffers[name] = new Float64Array(WINDOW_SIZE);
    }
    this._scratch = new Float64Array(WINDOW_SIZE);

    this.sampleCount = 0;
    this.writeIdx = 0;
    this.lastFrameNow = null;
    this.lastEvalNow = -Infinity;
    this.sessionStartNow = this._now();
    this.warmupMs = 4500;
    this.graceUntilNow = 0;
    this.lastAlertNow = -Infinity;
    this.alertCooldownMs = 90000;

    this.alertsEnabled = true;
    this.alertsMuted = false;
    this.suspended = false;
    this.cleanCapture = false;
    this.documentHidden = false;
    this.idleThrottled = false;
    this.fpsCap = 0;
    this._pendingBaselineCapture = false;
    this.alertsCount = 0;

    // Rolling streak start timestamps (null when not in streak)
    this.lowFpsSince = null;
    this.heavyWorkSince = null;
    this.highRefreshBurnSince = null;
    this.degradedSince = null;

    // Long-frame event timestamps (pruned to 10s / 8s windows)
    this.longFrames50 = [];
    this.longFrames100 = [];
    this.stutterFrames120 = [];

    // Session totals & baselines
    this.totalLongFrames50 = 0;
    this.totalLongFrames100 = 0;
    this.maxFrameIntervalMs = 0;
    this.maxWorkMs = 0;
    this.baselineFps = null;
    this.baselineGeometries = null;
    this.baselineTextures = null;
    this.sessionBaselineGeometries = null;
    this.sessionBaselineTextures = null;
    this.startHeapMB = null;
    this.lastFloorLoadMs = 0;

    // Cached renderer.info snapshot
    this.rendererStats = {
      calls: 0,
      triangles: 0,
      geometries: 0,
      textures: 0,
      programs: 0,
    };

    // Cached last evaluated metrics for HUD & reports
    this._latest = {
      avgIntervalMs: 0,
      p95IntervalMs: 0,
      maxWindowIntervalMs: 0,
      avgFps: 0,
      fps1PctLow: 0,
      avgWorkMs: 0,
      p95WorkMs: 0,
      maxWindowWorkMs: 0,
      phaseStats: {},
      status: 'ok',
    };
    for (const name of PHASE_NAMES) {
      this._latest.phaseStats[name] = { avg: 0, max: 0 };
    }

    // Recent events ring buffer (max 12 items)
    this.events = [];

    this.gpuInfo = this._readGpuInfo(renderer, canvas);
  }

  _readGpuInfo(renderer, canvas) {
    const info = {
      renderer: 'unknown',
      vendor: 'unknown',
      maxTextureSize: null,
      shadowEnabled: Boolean(renderer?.shadowMap?.enabled),
      shadowType: renderer?.shadowMap ? readShadowTypeName(renderer.shadowMap.type) : 'unknown',
      shadowMapSize: null,
      hardwareConcurrency: typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
        ? navigator.hardwareConcurrency
        : null,
      deviceMemoryGB: typeof navigator !== 'undefined' && Number.isFinite(navigator.deviceMemory)
        ? navigator.deviceMemory
        : null,
      pixelRatio: typeof renderer?.getPixelRatio === 'function'
        ? renderer.getPixelRatio()
        : (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
    };

    try {
      const gl = typeof renderer?.getContext === 'function'
        ? renderer.getContext()
        : (canvas && typeof canvas.getContext === 'function' ? canvas.getContext('webgl2') || canvas.getContext('webgl') : null);
      if (gl) {
        const ext = gl.getExtension?.('WEBGL_debug_renderer_info');
        if (ext) {
          const r = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
          const v = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL);
          if (r) info.renderer = String(r);
          if (v) info.vendor = String(v);
        } else {
          const r = gl.getParameter(gl.RENDERER);
          const v = gl.getParameter(gl.VENDOR);
          if (r) info.renderer = String(r);
          if (v) info.vendor = String(v);
        }
        const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        if (Number.isFinite(maxTex)) info.maxTextureSize = maxTex;
      }
    } catch {
      // Ignore WebGL parameter read errors in restricted contexts or Node tests
    }

    return info;
  }

  _resetStreaks() {
    this.lowFpsSince = null;
    this.heavyWorkSince = null;
    this.highRefreshBurnSince = null;
    this.degradedSince = null;
  }

  _sampleRendererInfo() {
    const info = this.renderer?.info;
    if (!info) return;
    if (info.render) {
      this.rendererStats.calls = info.render.calls || 0;
      this.rendererStats.triangles = info.render.triangles || 0;
    }
    if (info.memory) {
      this.rendererStats.geometries = info.memory.geometries || 0;
      this.rendererStats.textures = info.memory.textures || 0;
    }
    this.rendererStats.programs = Array.isArray(info.programs) ? info.programs.length : 0;
  }

  recordEvent(label) {
    const tSec = round(Math.max(0, (this._now() - this.sessionStartNow) / 1000), 1);
    this.events.push({ tSec, label: String(label) });
    if (this.events.length > MAX_EVENTS) {
      this.events.shift();
    }
  }

  notifyFloorLoaded(loadMs, floorNum = 1) {
    const now = this._now();
    this.lastFloorLoadMs = Number.isFinite(loadMs) ? loadMs : 0;
    this.graceUntilNow = Math.max(this.graceUntilNow, now + 1500);
    this._resetStreaks();
    this.recordEvent(`floor_${floorNum}_load (${Math.round(this.lastFloorLoadMs)}ms)`);
    this._sampleRendererInfo();
    // Re-capture per-floor geometry/texture baseline once the new floor's assets settle
    // so one-time uploads for a newly introduced Special Room/enemy don't look like leaks.
    this._pendingBaselineCapture = true;
  }

  notifyVisibilityChange(hidden) {
    const isHidden = Boolean(hidden);
    if (isHidden === this.documentHidden) return;
    this.documentHidden = isHidden;
    this._resetStreaks();
    this.lastFrameNow = null;
    if (!isHidden) {
      this.graceUntilNow = Math.max(this.graceUntilNow, this._now() + 1500);
      this.recordEvent('tab_visible');
    } else {
      this.recordEvent('tab_hidden');
    }
  }

  notifyWebGLContextLost() {
    this.recordEvent('webgl_context_lost');
    if (this.cleanCapture || !this.alertsEnabled) return null;
    const trigger = {
      code: 'webgl_context_lost',
      title: 'WebGL GPU Context Lost',
      detail: 'The browser lost the WebGL context (often caused by GPU driver reset, overheating, or VRAM exhaustion).',
    };
    this.lastAlertNow = this._now();
    this.alertsCount++;
    const report = this.buildReport(trigger);
    this.onIssueDetected?.(report);
    return report;
  }

  setSuspended(flag) {
    const next = Boolean(flag);
    if (next === this.suspended) return;
    this.suspended = next;
    this._resetStreaks();
    if (!next) {
      this.lastFrameNow = null;
      this.graceUntilNow = Math.max(this.graceUntilNow, this._now() + 800);
    }
  }

  setAlertsEnabled(flag) {
    this.alertsEnabled = Boolean(flag);
    if (!this.alertsEnabled) this._resetStreaks();
  }

  setAlertsMuted(flag) {
    this.alertsMuted = Boolean(flag);
    if (this.alertsMuted) this._resetStreaks();
  }

  setCleanCapture(flag) {
    this.cleanCapture = Boolean(flag);
  }

  setIdleThrottled(flag) {
    const next = Boolean(flag);
    if (next === this.idleThrottled) return;
    this.idleThrottled = next;
    this._resetStreaks();
    if (!next) {
      this.lastFrameNow = null;
      this.graceUntilNow = Math.max(this.graceUntilNow, this._now() + 800);
    }
  }

  setFpsCap(cap) {
    const next = Math.max(0, Math.round(Number(cap) || 0));
    if (next === this.fpsCap) return;
    this.fpsCap = next;
    this.baselineFps = null;
    this._resetStreaks();
    this.graceUntilNow = Math.max(this.graceUntilNow, this._now() + 1000);
  }

  recordFrame(now, frameStart, phases = {}) {
    if (this.documentHidden || this.suspended) {
      this.lastFrameNow = now;
      this._resetStreaks();
      return;
    }

    if (this.lastFrameNow === null) {
      this.lastFrameNow = now;
      return;
    }

    const intervalMs = now - this.lastFrameNow;
    this.lastFrameNow = now;

    // Ignore tab pauses, debugger breaks, or non-monotonic timestamps
    if (!Number.isFinite(intervalMs) || intervalMs <= 0 || intervalMs > 2000) {
      this._resetStreaks();
      this.graceUntilNow = Math.max(this.graceUntilNow, now + 1000);
      return;
    }

    if (this.idleThrottled) {
      this._resetStreaks();
      const workMs = Number.isFinite(phases.totalWorkMs)
        ? Math.max(0, phases.totalWorkMs)
        : Math.max(0, this._now() - frameStart);
      const idx = this.writeIdx;
      this.workTimes[idx] = workMs;
      for (const name of PHASE_NAMES) {
        const v = phases[name];
        this.phaseBuffers[name][idx] = Number.isFinite(v) && v >= 0 ? v : 0;
      }
      this.frameIntervals[idx] = intervalMs;
      this.writeIdx = (idx + 1) % WINDOW_SIZE;
      if (this.sampleCount < WINDOW_SIZE) {
        this.sampleCount++;
      }
      this._sampleRendererInfo();
      if (now - this.lastEvalNow >= 250) {
        this._evaluate(now);
      }
      return;
    }

    const workMs = Number.isFinite(phases.totalWorkMs)
      ? Math.max(0, phases.totalWorkMs)
      : Math.max(0, this._now() - frameStart);

    const idx = this.writeIdx;
    this.frameIntervals[idx] = intervalMs;
    this.workTimes[idx] = workMs;
    for (const name of PHASE_NAMES) {
      const v = phases[name];
      this.phaseBuffers[name][idx] = Number.isFinite(v) && v >= 0 ? v : 0;
    }
    this.writeIdx = (idx + 1) % WINDOW_SIZE;
    if (this.sampleCount < WINDOW_SIZE) {
      this.sampleCount++;
    }

    if (now >= this.graceUntilNow) {
      if (intervalMs >= 50) {
        this.longFrames50.push(now);
        this.totalLongFrames50++;
      }
      if (intervalMs >= 100) {
        this.longFrames100.push(now);
        this.totalLongFrames100++;
      }
      if (intervalMs >= 120) {
        this.stutterFrames120.push(now);
      }
      if (intervalMs > this.maxFrameIntervalMs) this.maxFrameIntervalMs = intervalMs;
      if (workMs > this.maxWorkMs) this.maxWorkMs = workMs;
    }

    this._sampleRendererInfo();

    if (now - this.lastEvalNow >= 250) {
      this._evaluate(now);
    }
  }

  _pruneWindow(arr, cutoff) {
    let drop = 0;
    while (drop < arr.length && arr[drop] < cutoff) drop++;
    if (drop > 0) arr.splice(0, drop);
  }

  _evaluate(now) {
    this.lastEvalNow = now;
    this._pruneWindow(this.longFrames50, now - 10000);
    this._pruneWindow(this.longFrames100, now - 10000);
    this._pruneWindow(this.stutterFrames120, now - 8000);

    const count = this.sampleCount;
    const iStats = computeStatsFromBuffer(this.frameIntervals, count, this._scratch);
    const wStats = computeStatsFromBuffer(this.workTimes, count, this._scratch);

    const avgFps = iStats.avg > 0 ? 1000 / iStats.avg : 0;
    const fps1PctLow = iStats.p99 > 0 ? 1000 / iStats.p99 : 0;

    for (const name of PHASE_NAMES) {
      const ps = computeStatsFromBuffer(this.phaseBuffers[name], count, this._scratch);
      this._latest.phaseStats[name].avg = ps.avg;
      this._latest.phaseStats[name].max = ps.max;
    }

    this._latest.avgIntervalMs = iStats.avg;
    this._latest.p95IntervalMs = iStats.p95;
    this._latest.maxWindowIntervalMs = iStats.max;
    this._latest.avgFps = avgFps;
    this._latest.fps1PctLow = fps1PctLow;
    this._latest.avgWorkMs = wStats.avg;
    this._latest.p95WorkMs = wStats.p95;
    this._latest.maxWindowWorkMs = wStats.max;

    const mem = readMemoryMB();
    if (this.startHeapMB === null && mem.heapUsedMB !== null) {
      this.startHeapMB = mem.heapUsedMB;
    }

    const warmedUp = (now - this.sessionStartNow >= this.warmupMs) && count >= 30;
    if (this._pendingBaselineCapture && count >= 10 && now >= this.graceUntilNow && this.renderer?.info?.memory) {
      if (this.sessionBaselineGeometries === null) {
        this.sessionBaselineGeometries = this.rendererStats.geometries;
        this.sessionBaselineTextures = this.rendererStats.textures;
      }
      this.baselineGeometries = this.rendererStats.geometries;
      this.baselineTextures = this.rendererStats.textures;
      this._pendingBaselineCapture = false;
    }
    if (!this.idleThrottled && warmedUp && avgFps >= 30) {
      if (this.baselineFps === null) {
        this.baselineFps = avgFps;
      } else if (avgFps > this.baselineFps && now - this.sessionStartNow < this.warmupMs + 10000) {
        this.baselineFps = avgFps;
      }
    }

    // Live status color for HUD pill (respect intentional 30 FPS eco cap)
    const lowCrit = this.fpsCap > 0 && this.fpsCap <= 30 ? 20 : 25;
    const lowWarn = this.fpsCap > 0 && this.fpsCap <= 30 ? 26 : 40;
    let status = 'ok';
    if (this.idleThrottled) {
      status = 'ok';
    } else if (avgFps > 0 && (avgFps < lowCrit || wStats.avg >= 22 || this.stutterFrames120.length >= 3)) {
      status = 'critical';
    } else if (avgFps > 0 && (avgFps < lowWarn || wStats.avg >= 14 || (avgFps >= 90 && wStats.avg >= 9))) {
      status = 'warn';
    }
    this._latest.status = status;

    // Automatic popup eligibility
    if (
      !this.alertsEnabled ||
      this.alertsMuted ||
      this.cleanCapture ||
      this.suspended ||
      this.documentHidden ||
      this.idleThrottled ||
      !warmedUp ||
      now < this.graceUntilNow ||
      now - this.lastAlertNow < this.alertCooldownMs
    ) {
      return;
    }

    let trigger = null;

    // 1. Sustained low FPS (< lowCrit for >= 3s)
    if (avgFps < lowCrit) {
      if (this.lowFpsSince === null) this.lowFpsSince = now;
      if (!trigger && now - this.lowFpsSince >= 3000) {
        trigger = {
          code: 'sustained_low_fps',
          title: 'Sustained Low Frame Rate',
          detail: `Average frame rate stayed below ${lowCrit} FPS (${round(avgFps)} FPS) for over 3 seconds.`,
        };
      }
    } else {
      this.lowFpsSince = null;
    }

    // 2. Severe stutter (>= 4 frames >= 120ms in last 8s)
    if (!trigger && this.stutterFrames120.length >= 4) {
      trigger = {
        code: 'severe_stutter',
        title: 'Severe Frame Stutters Detected',
        detail: `${this.stutterFrames120.length} frames took 120ms or longer within the last 8 seconds.`,
      };
    }

    // 3. Baseline FPS degradation (thermal throttling / progressive slowdown)
    // Guard with a smoothness floor so normal variance on high-refresh monitors (e.g. 165 -> 75 FPS)
    // never fires a false-positive thermal alert while frame rate is still well above 60 FPS.
    const degradeFloorFps = this.fpsCap > 0 ? Math.max(20, this.fpsCap * 0.85) : 55;
    if (
      this.baselineFps !== null &&
      this.baselineFps >= 40 &&
      avgFps <= this.baselineFps * 0.6 &&
      avgFps < degradeFloorFps
    ) {
      if (this.degradedSince === null) this.degradedSince = now;
      if (!trigger && now - this.degradedSince >= 6000) {
        trigger = {
          code: 'thermal_or_fps_degradation',
          title: 'Performance Drop vs. Baseline',
          detail: `FPS dropped from ${round(this.baselineFps)} FPS baseline to ${round(avgFps)} FPS (${Math.round((avgFps / this.baselineFps) * 100)}%) for over 6 seconds — possible thermal throttling or rising scene cost.`,
        };
      }
    } else {
      this.degradedSince = null;
    }

    // 4. Sustained heavy CPU/render work (overheating risk)
    if (wStats.avg >= 20) {
      if (this.heavyWorkSince === null) this.heavyWorkSince = now;
      if (!trigger && now - this.heavyWorkSince >= 6000) {
        trigger = {
          code: 'sustained_heavy_load',
          title: 'Sustained Heavy Frame Load',
          detail: `Main-thread frame work averaged ${round(wStats.avg)}ms for over 6 seconds, which can cause slowdowns and heat buildup.`,
        };
      }
    } else {
      this.heavyWorkSince = null;
    }

    if (avgFps >= 90 && wStats.avg >= 9) {
      if (this.highRefreshBurnSince === null) this.highRefreshBurnSince = now;
      if (!trigger && now - this.highRefreshBurnSince >= 15000) {
        trigger = {
          code: 'sustained_heavy_load',
          title: 'High-Refresh Thermal Load',
          detail: `Game is rendering at ${round(avgFps)} FPS with ${round(wStats.avg)}ms active work per frame for 15s+, sustaining heavy CPU/GPU heat load.`,
        };
      }
    } else {
      this.highRefreshBurnSince = null;
    }

    // 5. Resource / memory growth leak check
    if (!trigger) {
      const geoDelta = this.baselineGeometries !== null ? this.rendererStats.geometries - this.baselineGeometries : 0;
      const texDelta = this.baselineTextures !== null ? this.rendererStats.textures - this.baselineTextures : 0;
      const heapDelta = this.startHeapMB !== null && mem.heapUsedMB !== null ? mem.heapUsedMB - this.startHeapMB : 0;
      const heapFrac = mem.heapLimitMB && mem.heapUsedMB !== null ? mem.heapUsedMB / mem.heapLimitMB : 0;

      if (geoDelta > 250) {
        trigger = {
          code: 'resource_growth',
          title: 'GPU Geometry Growth Detected',
          detail: `Cached WebGL geometries grew by +${geoDelta} (now ${this.rendererStats.geometries}) since floor baseline — possible geometry leak.`,
        };
      } else if (texDelta > 120) {
        trigger = {
          code: 'resource_growth',
          title: 'GPU Texture Growth Detected',
          detail: `Cached WebGL textures grew by +${texDelta} (now ${this.rendererStats.textures}) since floor baseline — possible texture leak.`,
        };
      } else if (heapFrac >= 0.82) {
        trigger = {
          code: 'resource_growth',
          title: 'High JS Heap Memory Usage',
          detail: `JS heap reached ${round(mem.heapUsedMB)} MB (${Math.round(heapFrac * 100)}% of ${round(mem.heapLimitMB)} MB limit).`,
        };
      } else if (heapDelta >= 250) {
        trigger = {
          code: 'resource_growth',
          title: 'JS Heap Memory Growth Detected',
          detail: `JS heap grew by +${round(heapDelta)} MB since session start (now ${round(mem.heapUsedMB)} MB).`,
        };
      }
    }

    if (trigger) {
      this.lastAlertNow = now;
      this.alertsCount++;
      this._resetStreaks();
      this.recordEvent(`alert:${trigger.code}`);
      const report = this.buildReport(trigger);
      this.onIssueDetected?.(report);
    }
  }

  _diagnoseLikelyCause(m, mem, ctx, geoDelta, texDelta) {
    if (m.avgFps <= 0) return 'Collecting initial frame timing samples.';

    let topPhase = 'render';
    let topPhaseAvg = 0;
    for (const name of PHASE_NAMES) {
      const a = m.phaseStats[name]?.avg || 0;
      if (a > topPhaseAvg) {
        topPhaseAvg = a;
        topPhase = name;
      }
    }

    const bufW = this.canvas?.width || 0;
    const bufH = this.canvas?.height || 0;
    const megapixels = (bufW * bufH) / 1e6;
    const cpuBudgetPct = m.avgIntervalMs > 0 ? (m.avgWorkMs / m.avgIntervalMs) * 100 : 0;

    const causes = [];
    if (geoDelta > 250 || texDelta > 120) {
      causes.push(`GPU resource leak suspected (geometries +${geoDelta}, textures +${texDelta})`);
    }
    if (mem.heapLimitMB && mem.heapUsedMB / mem.heapLimitMB >= 0.82) {
      causes.push(`JS heap near limit (${Math.round((mem.heapUsedMB / mem.heapLimitMB) * 100)}%)`);
    }
    if (m.avgFps >= 90 && m.avgWorkMs >= 9) {
      causes.push(`Uncapped high-refresh loop (${round(m.avgFps)} FPS) driving sustained heat/power draw`);
    }
    if (m.avgWorkMs >= 14) {
      causes.push(`Main-thread bottleneck in "${topPhase}" phase (${round(topPhaseAvg)}ms avg / ${Math.round(cpuBudgetPct)}% frame budget)`);
    } else if (m.avgIntervalMs >= 30 && m.avgWorkMs < m.avgIntervalMs * 0.45) {
      causes.push(`GPU fill-rate, shadow/bloom, or thermal throttle bound (frame ${round(m.avgIntervalMs)}ms vs JS work ${round(m.avgWorkMs)}ms${megapixels > 0 ? `, ${round(megapixels, 2)}MP buffer` : ''})`);
    }
    const degradeFloorFps = this.fpsCap > 0 ? Math.max(20, this.fpsCap * 0.85) : 55;
    if (
      this.baselineFps &&
      this.baselineFps >= 40 &&
      m.avgFps <= this.baselineFps * 0.6 &&
      m.avgFps < degradeFloorFps
    ) {
      causes.push(`Sharp slowdown vs ${round(this.baselineFps)} FPS baseline (possible thermal throttling)`);
    }
    if (causes.length === 0) {
      if (this.stutterFrames120.length >= 3) {
        causes.push(`Intermittent stutter spikes (max ${round(m.maxWindowIntervalMs)}ms, peak phase "${topPhase}")`);
      } else {
        causes.push('No major bottleneck detected in current rolling window.');
      }
    }
    return causes.join('; ');
  }

  buildReport(trigger = { code: 'manual', title: 'Performance Snapshot', detail: 'Captured manually by player.' }) {
    const now = this._now();
    this._sampleRendererInfo();
    const ctx = (typeof this.getContextSnapshot === 'function' ? this.getContextSnapshot() : null) || {};
    const mem = readMemoryMB();

    // Ensure latest stats are fresh if we have samples
    if (this.sampleCount > 0 && now !== this.lastEvalNow) {
      const count = this.sampleCount;
      const iStats = computeStatsFromBuffer(this.frameIntervals, count, this._scratch);
      const wStats = computeStatsFromBuffer(this.workTimes, count, this._scratch);
      this._latest.avgIntervalMs = iStats.avg;
      this._latest.p95IntervalMs = iStats.p95;
      this._latest.maxWindowIntervalMs = iStats.max;
      this._latest.avgFps = iStats.avg > 0 ? 1000 / iStats.avg : 0;
      this._latest.fps1PctLow = iStats.p99 > 0 ? 1000 / iStats.p99 : 0;
      this._latest.avgWorkMs = wStats.avg;
      this._latest.p95WorkMs = wStats.p95;
      this._latest.maxWindowWorkMs = wStats.max;
      for (const name of PHASE_NAMES) {
        const ps = computeStatsFromBuffer(this.phaseBuffers[name], count, this._scratch);
        this._latest.phaseStats[name].avg = ps.avg;
        this._latest.phaseStats[name].max = ps.max;
      }
    }

    const m = this._latest;
    const geoDelta = this.baselineGeometries !== null ? this.rendererStats.geometries - this.baselineGeometries : 0;
    const texDelta = this.baselineTextures !== null ? this.rendererStats.textures - this.baselineTextures : 0;
    const sessionGeoDelta = this.sessionBaselineGeometries !== null ? this.rendererStats.geometries - this.sessionBaselineGeometries : geoDelta;
    const sessionTexDelta = this.sessionBaselineTextures !== null ? this.rendererStats.textures - this.sessionBaselineTextures : texDelta;
    const heapDelta = this.startHeapMB !== null && mem.heapUsedMB !== null ? mem.heapUsedMB - this.startHeapMB : null;
    const cpuBudgetPct = m.avgIntervalMs > 0 ? Math.min(999, (m.avgWorkMs / m.avgIntervalMs) * 100) : 0;
    const sessionSec = round(Math.max(0, (now - this.sessionStartNow) / 1000), 1);

    const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 0;
    const bufW = this.canvas?.width || 0;
    const bufH = this.canvas?.height || 0;
    const dpr = typeof rendererDprFallback(this.renderer, this.gpuInfo) === 'number'
      ? rendererDprFallback(this.renderer, this.gpuInfo)
      : this.gpuInfo.pixelRatio;
    const megapixels = (bufW * bufH) / 1e6;

    const likelyCause = this._diagnoseLikelyCause(m, mem, ctx, geoDelta, texDelta);

    const phaseLines = PHASE_NAMES.map((name) => {
      const ps = m.phaseStats[name];
      return `${name} ${round(ps.avg, 2)}ms (peak ${round(ps.max, 1)}ms)`;
    }).join(' | ');

    const eventsText = this.events.length > 0
      ? this.events.map((e) => `- [${e.tSec}s] ${e.label}`).join('\n')
      : '- (none recorded)';

    const heapStr = mem.heapUsedMB !== null
      ? `${round(mem.heapUsedMB, 1)} MB${mem.heapLimitMB ? ` / ${round(mem.heapLimitMB, 0)} MB (${Math.round((mem.heapUsedMB / mem.heapLimitMB) * 100)}%)` : ''}${heapDelta !== null ? `, delta ${heapDelta >= 0 ? '+' : ''}${round(heapDelta, 1)} MB` : ''}`
      : 'unavailable (non-Chromium browser)';

    const liveShadowEnabled = ctx.shadowEnabled !== undefined ? Boolean(ctx.shadowEnabled) : this.gpuInfo.shadowEnabled;
    const liveShadowSize = ctx.shadowMapSize ? `, ${ctx.shadowMapSize}px` : '';
    const liveBloomStr = ctx.bloomEnabled === false ? 'OFF' : 'ON';
    const fpsCapStr = (ctx.fpsCap ?? this.fpsCap) > 0 ? `${ctx.fpsCap ?? this.fpsCap} FPS` : 'Uncapped';
    const qualityStr = ctx.graphicsQuality ? String(ctx.graphicsQuality) : 'unknown';

    const promptLines = [
      'My Clay Alchemist Dungeon game had a performance issue. Please analyze this diagnostic report and help me debug and fix the root cause:',
      '',
      '### Trigger',
      `- Reason: ${trigger.title} (\`${trigger.code}\`)`,
      `- Detail: ${trigger.detail}`,
      `- Likely Cause: ${likelyCause}`,
      `- Mode: ${ctx.mode ?? 'unknown'} | Floor: ${ctx.floor ?? '?'} | Seed: ${ctx.seed || '?'} | Theme: ${ctx.floorTheme || '?'}`,
      `- Session Duration: ${sessionSec}s | Alerts This Session: ${this.alertsCount}`,
      '',
      '### Frame & Timing Breakdown',
      `- FPS: ${round(m.avgFps, 1)} avg | ${round(m.fps1PctLow, 1)} 1% low | baseline ${this.baselineFps ? `${round(this.baselineFps, 1)} FPS` : 'establishing'} | cap ${fpsCapStr}`,
      `- Frame Interval: ${round(m.avgIntervalMs, 1)}ms avg | ${round(m.p95IntervalMs, 1)}ms p95 | ${round(m.maxWindowIntervalMs, 1)}ms window max | ${round(this.maxFrameIntervalMs, 1)}ms session max`,
      `- JS Frame Work: ${round(m.avgWorkMs, 2)}ms avg | ${round(m.p95WorkMs, 1)}ms p95 | ${round(m.maxWindowWorkMs, 1)}ms window max | ${round(this.maxWorkMs, 1)}ms session max (${Math.round(cpuBudgetPct)}% of frame interval)`,
      `- Phase Timings: ${phaseLines}`,
      `- Long Frames (last 10s): >50ms: ${this.longFrames50.length} (total ${this.totalLongFrames50}) | >100ms: ${this.longFrames100.length} (total ${this.totalLongFrames100}) | >=120ms (8s): ${this.stutterFrames120.length}`,
      `- Floor Load: ${round(this.lastFloorLoadMs, 1)}ms | Last Wall Breach: ${round(ctx.lastBreachFrameMs ?? 0, 1)}ms`,
      '',
      '### Renderer & Hardware',
      `- Viewport: ${vw}x${vh} CSS px | DPR: ${round(dpr, 2)} | Canvas Buffer: ${bufW}x${bufH} px (${round(megapixels, 2)} MP)`,
      `- GPU: ${this.gpuInfo.renderer} (Vendor: ${this.gpuInfo.vendor})`,
      `- Post/Shadows: Quality ${qualityStr} | ShadowMap ${liveShadowEnabled ? `ON (${this.gpuInfo.shadowType}${liveShadowSize})` : 'OFF'} | UnrealBloom (half-res) ${liveBloomStr} | Animation: ${ctx.smoothAnimation ? 'Smooth 60fps' : 'Stop-Motion 12fps'}`,
      `- Draw Calls: ${this.rendererStats.calls} | Triangles: ${this.rendererStats.triangles.toLocaleString()} | Programs: ${this.rendererStats.programs}`,
      `- GPU Memory Counts: Geometries ${this.rendererStats.geometries} (floor ${geoDelta >= 0 ? '+' : ''}${geoDelta}, session ${sessionGeoDelta >= 0 ? '+' : ''}${sessionGeoDelta}) | Textures ${this.rendererStats.textures} (floor ${texDelta >= 0 ? '+' : ''}${texDelta}, session ${sessionTexDelta >= 0 ? '+' : ''}${sessionTexDelta})`,
      `- JS Heap: ${heapStr}`,
      `- CPU/RAM Hints: ${this.gpuInfo.hardwareConcurrency ?? '?'} logical cores | ${this.gpuInfo.deviceMemoryGB ?? '?'} GB deviceMemory | MaxTex ${this.gpuInfo.maxTextureSize ?? '?'}`,
      '',
      '### Active Scene State',
      `- Lights: ${ctx.pointLightsVisible ?? '?'}/${ctx.pointLightsTotal ?? '?'} point lights active`,
      `- Entities: goblins ${ctx.goblinsAlive ?? '?'}/${ctx.goblinsTotal ?? '?'} | boss ${ctx.bossAlive ? 'alive' : 'none/dead'} | thief ${ctx.thiefAlive ? 'alive' : 'none/dead'} | projectiles ${ctx.projectiles ?? 0} | gasClouds ${ctx.gasClouds ?? 0}`,
      `- VFX & Props: puffs ${ctx.puffs ?? 0} | debris ${ctx.debris ?? 0} | traps ${ctx.traps ?? 0} | chests ${ctx.chests ?? 0} | blockers ${ctx.blockers ?? 0} | reagents ${ctx.reagentPickups ?? 0} | bubbles ${ctx.activeBubbles ?? 0}`,
      `- Dungeon: torches ${ctx.torches ?? 0} | crackedWalls ${ctx.crackedWalls ?? 0} | consoleErrors ${ctx.consoleErrors ?? 0}`,
      '',
      '### Recent Events',
      eventsText,
    ];

    const promptText = promptLines.join('\n');

    return {
      trigger,
      timestamp: new Date().toISOString(),
      status: m.status,
      likelyCause,
      metrics: {
        avgFps: round(m.avgFps, 1),
        fps1PctLow: round(m.fps1PctLow, 1),
        baselineFps: this.baselineFps ? round(this.baselineFps, 1) : null,
        avgIntervalMs: round(m.avgIntervalMs, 1),
        p95IntervalMs: round(m.p95IntervalMs, 1),
        maxFrameIntervalMs: round(this.maxFrameIntervalMs, 1),
        avgWorkMs: round(m.avgWorkMs, 2),
        p95WorkMs: round(m.p95WorkMs, 1),
        cpuBudgetPct: Math.round(cpuBudgetPct),
        drawCalls: this.rendererStats.calls,
        triangles: this.rendererStats.triangles,
        geometries: this.rendererStats.geometries,
        geoDelta,
        textures: this.rendererStats.textures,
        texDelta,
        programs: this.rendererStats.programs,
        heapUsedMB: mem.heapUsedMB !== null ? round(mem.heapUsedMB, 1) : null,
        heapLimitMB: mem.heapLimitMB !== null ? round(mem.heapLimitMB, 0) : null,
        bufferW: bufW,
        bufferH: bufH,
        longFrames50: this.longFrames50.length,
        longFrames100: this.longFrames100.length,
        stutterFrames120: this.stutterFrames120.length,
      },
      promptText,
    };
  }

  getHudSummary() {
    return {
      fps: round(this._latest.avgFps, 0),
      workMs: round(this._latest.avgWorkMs, 1),
      status: this._latest.status,
      drawCalls: this.rendererStats.calls,
      triangles: this.rendererStats.triangles,
      alertsCount: this.alertsCount,
    };
  }
}

function rendererDprFallback(renderer, gpuInfo) {
  if (renderer && typeof renderer.getPixelRatio === 'function') {
    try {
      return renderer.getPixelRatio();
    } catch {
      return gpuInfo.pixelRatio;
    }
  }
  return gpuInfo.pixelRatio;
}
