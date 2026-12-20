import assert from 'node:assert/strict';
import { PerfMonitor } from '../src/game/perfMonitor.js';

function createHarness(startNow = 0) {
  let now = startNow;
  const renderer = {
    info: {
      render: { calls: 42, triangles: 125000 },
      memory: { geometries: 80, textures: 35 },
      programs: [{}, {}, {}],
    },
    shadowMap: { enabled: true, type: 2 },
    getPixelRatio: () => 1.5,
  };
  const canvas = { width: 1920, height: 1080 };
  const alerts = [];
  const monitor = new PerfMonitor({
    renderer,
    canvas,
    nowFn: () => now,
    getContextSnapshot: () => ({
      mode: 'gameplay',
      floor: 2,
      seed: 'amber-4242',
      floorTheme: 'foundry',
      smoothAnimation: false,
      pointLightsVisible: 11,
      pointLightsTotal: 11,
      goblinsAlive: 6,
      goblinsTotal: 8,
      bossAlive: false,
      thiefAlive: true,
      projectiles: 2,
      gasClouds: 1,
      puffs: 10,
      debris: 14,
      traps: 7,
      chests: 3,
      blockers: 5,
      reagentPickups: 4,
      activeBubbles: 1,
      torches: 12,
      crackedWalls: 2,
      consoleErrors: 0,
      lastBreachFrameMs: 14.2,
    }),
    onIssueDetected: (report) => alerts.push(report),
  });

  function stepFrames(count, intervalMs, workMs = 4.0, phases = {}) {
    for (let i = 0; i < count; i++) {
      now += intervalMs;
      monitor.recordFrame(now, now - workMs, {
        totalWorkMs: workMs,
        dungeon: phases.dungeon ?? 0.5,
        entities: phases.entities ?? 1.2,
        effects: phases.effects ?? 0.4,
        lighting: phases.lighting ?? 0.3,
        ui: phases.ui ?? 0.2,
        render: phases.render ?? Math.max(0, workMs - 2.6),
      });
    }
  }

  return {
    monitor,
    renderer,
    alerts,
    getNow: () => now,
    setNow: (v) => { now = v; },
    stepFrames,
  };
}

function pass(msg) {
  console.log(`PASS: ${msg}`);
}

// 1. Healthy 60 FPS stream triggers zero alerts and reports status ok
{
  const h = createHarness();
  h.monitor.notifyFloorLoaded(220, 1);
  h.stepFrames(600, 16.67, 4.5); // 10s of steady 60 FPS
  assert.equal(h.alerts.length, 0, 'healthy 60 FPS should not trigger alerts');
  const hud = h.monitor.getHudSummary();
  assert.equal(hud.status, 'ok', `expected status ok, got ${hud.status}`);
  assert.ok(hud.fps >= 58 && hud.fps <= 62, `expected ~60 FPS, got ${hud.fps}`);
  pass('Healthy 60 FPS stream reports ok with zero alerts');
}

// 2. Warm-up period and post-floor-load grace window suppress premature alerts
{
  const h = createHarness();
  h.stepFrames(40, 80, 30); // 3.2s < 4.5s warmup
  assert.equal(h.alerts.length, 0, 'alerts must be suppressed during warmup');
  // Trigger floor load grace right when warmup would finish
  h.monitor.notifyFloorLoaded(400, 2);
  h.stepFrames(15, 80, 30); // 1.2s < 1.5s grace
  assert.equal(h.alerts.length, 0, 'alerts must be suppressed during floor-load grace');
  pass('Warm-up and floor-load grace windows suppress premature alerts');
}

// 3. Tab-hidden gap (>2000ms) does not falsely trigger stutter or low-FPS alerts
{
  const h = createHarness();
  h.stepFrames(350, 16.67, 4.0); // establish healthy baseline
  h.setNow(h.getNow() + 8000); // >2000ms pause gap
  h.stepFrames(1, 16.67, 4.0);
  h.stepFrames(120, 16.67, 4.0);
  assert.equal(h.alerts.length, 0, 'tab pause gap must not trigger false alerts');
  pass('Tab-hidden gap (>2000ms) does not trigger false alerts');
}

// 4. Sustained <25 FPS for >3s triggers sustained_low_fps with all required prompt sections
{
  const h = createHarness();
  h.monitor.notifyFloorLoaded(180, 1);
  h.stepFrames(320, 16.67, 4.0); // healthy warmup past 4.5s
  h.stepFrames(220, 55, 24, { render: 19 }); // ~18 FPS for >12s
  assert.equal(h.alerts.length, 1, 'should trigger exactly one alert');
  const rep = h.alerts[0];
  assert.equal(rep.trigger.code, 'sustained_low_fps', `expected sustained_low_fps, got ${rep.trigger.code}`);
  for (const heading of [
    '### Trigger',
    '### Frame & Timing Breakdown',
    '### Renderer & Hardware',
    '### Active Scene State',
    '### Recent Events',
  ]) {
    assert.ok(rep.promptText.includes(heading), `missing prompt section: ${heading}`);
  }
  pass('Sustained <25 FPS triggers sustained_low_fps with complete debug prompt');
}

// 5. Severe stutter (>=4 frames >=120ms in 8s) triggers severe_stutter
{
  const h = createHarness();
  h.stepFrames(320, 16.67, 4.0);
  for (let i = 0; i < 4; i++) {
    h.stepFrames(10, 16.67, 4.0);
    h.stepFrames(1, 135, 18);
  }
  h.stepFrames(20, 16.67, 4.0);
  assert.equal(h.alerts.length, 1, 'should trigger severe_stutter alert');
  assert.equal(h.alerts[0].trigger.code, 'severe_stutter', `expected severe_stutter, got ${h.alerts[0].trigger.code}`);
  pass('Severe stutter (>=4 frames >=120ms in 8s) triggers severe_stutter');
}

// 6. Baseline degradation (60 FPS -> 30 FPS for >6s) triggers thermal_or_fps_degradation
{
  const h = createHarness();
  h.stepFrames(350, 16.67, 4.0); // ~5.8s -> baseline ~60 FPS
  h.stepFrames(360, 33.33, 12.0); // ~12s at 30 FPS (<= 60% of 60 FPS)
  assert.equal(h.alerts.length, 1, 'should trigger baseline degradation alert');
  assert.equal(
    h.alerts[0].trigger.code,
    'thermal_or_fps_degradation',
    `expected thermal_or_fps_degradation, got ${h.alerts[0].trigger.code}`,
  );
  pass('Baseline degradation (60 -> 30 FPS) triggers thermal_or_fps_degradation');
}

// 7. Cooldown (90s) and alertsMuted suppress duplicate alerts
{
  const h = createHarness();
  h.stepFrames(320, 16.67, 4.0);
  h.stepFrames(220, 55, 24);
  assert.equal(h.alerts.length, 1, 'first alert fires');
  // Continue bad FPS for 30s (within 90s cooldown)
  h.stepFrames(540, 55, 24);
  assert.equal(h.alerts.length, 1, 'duplicate alert suppressed within 90s cooldown');
  // Mute and advance past 90s cooldown
  h.monitor.setAlertsMuted(true);
  h.stepFrames(1800, 55, 24); // ~99s more
  assert.equal(h.alerts.length, 1, 'alerts suppressed while muted');
  pass('90s cooldown and alertsMuted suppress duplicate alerts');
}

// 8. Initial WebGL upload does NOT falsely trigger; post-baseline growth (+300) triggers resource_growth
{
  const h = createHarness();
  h.renderer.info.memory.geometries = 3; // before floor upload
  h.monitor.notifyFloorLoaded(150, 1); // defers baseline capture until post-grace
  h.stepFrames(15, 16.67, 4.0);
  h.renderer.info.memory.geometries = 348; // simulates WebGL uploading floor on first frames
  h.stepFrames(310, 16.67, 4.0); // past grace + warmup; baseline captured as 348
  assert.equal(h.alerts.length, 0, 'initial WebGL floor upload must not trigger false resource_growth');
  h.renderer.info.memory.geometries = 648; // +300 delta after baseline capture
  h.stepFrames(25, 16.67, 4.0);
  assert.equal(h.alerts.length, 1, 'should trigger resource_growth alert after baseline');
  assert.equal(h.alerts[0].trigger.code, 'resource_growth', `expected resource_growth, got ${h.alerts[0].trigger.code}`);
  assert.ok(h.alerts[0].promptText.includes('+300'), 'prompt should report +300 geometry delta');
  pass('Initial upload ignored; post-baseline geometry growth (+300) triggers resource_growth');
}

// 9. High-refresh drop (165 -> 75 FPS) does NOT falsely trigger thermal_or_fps_degradation,
//    while a real drop below 55 FPS (165 -> 45 FPS) DOES trigger it.
{
  const h = createHarness();
  h.stepFrames(800, 6.06, 2.0); // ~4.8s at 165 FPS -> baseline ~165 FPS
  h.stepFrames(600, 13.33, 5.0); // ~8s at 75 FPS (smooth, well above 60 FPS)
  assert.equal(h.alerts.length, 0, '165 -> 75 FPS must not trigger false thermal alert');
  h.stepFrames(400, 22.22, 8.0); // ~8.9s at 45 FPS (<55 FPS and <=60% of 165)
  assert.equal(h.alerts.length, 1, '165 -> 45 FPS should trigger thermal_or_fps_degradation');
  assert.equal(h.alerts[0].trigger.code, 'thermal_or_fps_degradation');
  pass('High-refresh 165->75 FPS ignored; 165->45 FPS triggers thermal_or_fps_degradation');
}

// 10. Floor transition re-captures per-floor geometry baseline (prevents false leak on new Special Room)
{
  const h = createHarness();
  h.renderer.info.memory.geometries = 274;
  h.monitor.notifyFloorLoaded(40, 1);
  h.stepFrames(320, 16.67, 4.0); // floor 1 settled (session=274, floor=274)
  h.monitor.notifyFloorLoaded(25, 2);
  h.stepFrames(15, 16.67, 4.0);
  h.renderer.info.memory.geometries = 560; // +286 new Special Room / enemy models uploaded on floor 2
  h.stepFrames(120, 16.67, 4.0); // past floor 2 grace; floor 2 baseline recaptured as 560
  assert.equal(h.alerts.length, 0, 'floor 2 first-time model uploads must not trigger false resource_growth');
  const rep = h.monitor.buildReport();
  assert.ok(rep.promptText.includes('floor +0, session +286'), `expected floor +0, session +286 in report: ${rep.promptText}`);
  pass('Floor transition resets per-floor geo baseline while preserving session delta');
}

console.log('\nALL PERF MONITOR TESTS PASSED (10/10).');
