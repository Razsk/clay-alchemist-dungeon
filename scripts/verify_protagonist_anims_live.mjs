import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const require = createRequire(import.meta.url);
const puppeteer = require('C:\\Users\\Benjamin Hinnum\\.local\\share\\openmotion\\node_modules\\puppeteer-core');

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const HOST = '127.0.0.1';
const PORT = 4173;
const URL = `http://${HOST}:${PORT}/`;

const OUT_DIR =
  process.env.ANIM_QA_OUT_DIR ||
  'C:\\Users\\Benjamin Hinnum\\.gemini\\antigravity\\brain\\8ffb919f-8dec-4da1-a2e4-82d76fb04af1';

fs.mkdirSync(OUT_DIR, { recursive: true });

function checkHttp200(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 2000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensurePreviewServer() {
  if (await checkHttp200(URL)) {
    console.log(`INFO: Reusing running preview server at ${URL}`);
    return null;
  }
  const viteBin = path.join(REPO_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  console.log(`INFO: Starting vite preview server via ${process.execPath} ${viteBin}`);
  const child = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', HOST, '--port', String(PORT), '--strictPort'],
    {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  child.stdout.on('data', (d) => {
    const s = d.toString().trim();
    if (s) console.log(`[vite] ${s}`);
  });
  child.stderr.on('data', (d) => {
    const s = d.toString().trim();
    if (s) console.error(`[vite err] ${s}`);
  });

  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`vite preview exited early with code ${child.exitCode}`);
    }
    if (await checkHttp200(URL)) {
      console.log(`INFO: Preview server ready at ${URL}`);
      return child;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill('SIGTERM');
  throw new Error(`Timed out waiting for ${URL}`);
}

async function waitFrames(page, n = 4) {
  await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let c = 0;
        const step = () => {
          if (++c >= count) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    n,
  );
}

function fmtEuler(e) {
  if (!e) return 'null';
  return `(${e.x.toFixed(3)}, ${e.y.toFixed(3)}, ${e.z.toFixed(3)})`;
}

async function main() {
  let server = null;
  let browser = null;
  const consoleErrors = [];
  const pageErrors = [];
  const badHttp = [];

  try {
    server = await ensurePreviewServer();

    browser = await puppeteer.launch({
      executablePath: EDGE_PATH,
      headless: true,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--no-sandbox',
        '--disable-dev-shm-usage',
      ],
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });

    page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 400) badHttp.push(`${res.status()} ${res.url()}`);
    });

    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(
      () => window.__GAME_DEBUG__ && window.__GAME_DEBUG__.getState().loadedModels >= 54,
      { timeout: 45000 },
    );

    const preStart = await page.evaluate(() => window.__GAME_DEBUG__.getState());
    assert.ok(preStart.loadedModels >= 54, `Expected loadedModels >= 54, got ${preStart.loadedModels}`);
    console.log(`PASS: loadedModels=${preStart.loadedModels}`);

    await page.waitForSelector('#start-btn', { visible: true, timeout: 15000 });
    await page.click('#start-btn');
    await waitFrames(page, 6);

    const startedState = await page.evaluate(() => {
      if (window.__GAME_DEBUG__.getState().introActive && window.__GAME_DEBUG__.skipIntro) {
        window.__GAME_DEBUG__.skipIntro();
      }
      window.__GAME_DEBUG__.setCleanMode(false);
      window.__GAME_DEBUG__.setCameraPreset('closeup_protagonist');
      return window.__GAME_DEBUG__.getState();
    });
    assert.equal(startedState.started, true, 'Game did not start after clicking #start-btn');
    assert.ok(startedState.playerAnim, 'Expected state.playerAnim to be exposed');
    assert.ok(startedState.playerRig, 'Expected state.playerRig to be exposed');

    const loadedClips = (startedState.playerAnim.clipsLoaded || []).map((c) => c.toLowerCase());
    for (const req of ['idle', 'walk', 'throw']) {
      assert.ok(
        loadedClips.includes(req),
        `playerAnim.clipsLoaded missing "${req}" (got: ${JSON.stringify(startedState.playerAnim.clipsLoaded)})`,
      );
    }
    console.log(`PASS: playerAnim.clipsLoaded=${JSON.stringify(startedState.playerAnim.clipsLoaded)}`);

    // 1. IDLE screenshot
    await waitFrames(page, 6);
    const idleState = await page.evaluate(() => {
      window.__GAME_DEBUG__.setCameraPreset('closeup_protagonist');
      return window.__GAME_DEBUG__.getState();
    });
    assert.equal(idleState.playerAnim.state, 'idle', `Expected idle state, got ${idleState.playerAnim.state}`);
    await waitFrames(page, 2);
    const idlePath = path.join(OUT_DIR, 'protagonist_idle.png');
    await page.screenshot({ path: idlePath });
    console.log(
      `PASS: IDLE state=${idleState.playerAnim.state} mode=${idleState.playerAnim.mode} ` +
        `lLeg=${fmtEuler(idleState.playerRig.lLeg)} rLeg=${fmtEuler(idleState.playerRig.rLeg)} rArm=${fmtEuler(idleState.playerRig.rArm)} -> ${idlePath}`,
    );

    // 2. WALK screenshot (hold KeyW + KeyD, sample for max stride delta)
    const walkStartPos = idleState.playerPos;
    const idleLLegX = idleState.playerRig.lLeg.x;
    const idleRLegX = idleState.playerRig.rLeg.x;
    const idleRArmX = idleState.playerRig.rArm.x;

    await page.keyboard.down('KeyW');
    await page.keyboard.down('KeyD');
    await new Promise((r) => setTimeout(r, 280));
    await waitFrames(page, 4);

    let bestWalkState = null;
    for (let i = 0; i < 8; i++) {
      const st = await page.evaluate(() => {
        window.__GAME_DEBUG__.setCameraPreset('closeup_protagonist');
        return window.__GAME_DEBUG__.getState();
      });
      const legScore = Math.abs(st.playerRig.lLeg.x - idleLLegX) + Math.abs(st.playerRig.rLeg.x - idleRLegX);
      if (st.playerAnim.state === 'walk' && (!bestWalkState || legScore > bestWalkState.legScore)) {
        bestWalkState = { st, legScore };
      }
      if (legScore > 0.35 && st.playerAnim.state === 'walk') break;
      await waitFrames(page, 2);
    }

    assert.ok(bestWalkState, 'Never observed walk state while holding KeyW + KeyD');
    const walkState = bestWalkState.st;
    const walkPath = path.join(OUT_DIR, 'protagonist_walk.png');
    await page.screenshot({ path: walkPath });
    await page.keyboard.up('KeyW');
    await page.keyboard.up('KeyD');

    const movedDist = Math.hypot(
      walkState.playerPos.x - walkStartPos.x,
      walkState.playerPos.z - walkStartPos.z,
    );
    const lLegDelta = walkState.playerRig.lLeg.x - idleLLegX;
    const rLegDelta = walkState.playerRig.rLeg.x - idleRLegX;
    assert.ok(movedDist > 0.2, `Expected player movement > 0.2m, got ${movedDist.toFixed(3)}m`);
    assert.ok(
      Math.abs(lLegDelta) > 0.08 || Math.abs(rLegDelta) > 0.08,
      `Expected leg X rotation change during walk (dl=${lLegDelta.toFixed(3)}, dr=${rLegDelta.toFixed(3)})`,
    );
    console.log(
      `PASS: WALK state=${walkState.playerAnim.state} moved=${movedDist.toFixed(3)}m ` +
        `dlLegX=${lLegDelta.toFixed(3)} drLegX=${rLegDelta.toFixed(3)} ` +
        `lLeg=${fmtEuler(walkState.playerRig.lLeg)} rLeg=${fmtEuler(walkState.playerRig.rLeg)} rArm=${fmtEuler(walkState.playerRig.rArm)} -> ${walkPath}`,
    );

    // Wait briefly so player settles back to idle before clean throw capture
    await waitFrames(page, 4);

    // 3. THROW screenshot (trigger throw forward-right, capture mid-whip!)
    const throwPre = await page.evaluate(() => {
      const st = window.__GAME_DEBUG__.getState();
      const px = st.playerPos.x;
      const pz = st.playerPos.z;
      window.__GAME_DEBUG__.throwAt(px + 4.0, pz + 2.0, 'ember');
      window.__GAME_DEBUG__.setCameraPreset('closeup_protagonist');
      return window.__GAME_DEBUG__.getState();
    });
    console.log(`INFO: Throw triggered, activeProjectiles=${throwPre.activeProjectiles}, throwRemaining=${throwPre.playerAnim.throwRemaining}`);

    let bestThrowState = null;
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 35));
      await waitFrames(page, 2);
      const st = await page.evaluate(() => {
        window.__GAME_DEBUG__.setCameraPreset('closeup_protagonist');
        return window.__GAME_DEBUG__.getState();
      });
      const rArmDelta = Math.abs(st.playerRig.rArm.x - idleRArmX);
      const isThrowing = st.playerAnim.state === 'throw' || st.playerAnim.state === 'walk_throw';
      if (isThrowing && (!bestThrowState || rArmDelta > bestThrowState.rArmDelta)) {
        bestThrowState = { st, rArmDelta };
      }
      // Capture cleanly on the strong forward whip beat (after initial wind-up)
      if (isThrowing && st.playerRig.rArm.x < -0.55) break;
    }

    assert.ok(bestThrowState, 'Never observed throw / walk_throw state after throwAt');
    const throwState = bestThrowState.st;
    assert.ok(
      throwState.activeProjectiles > 0 || throwState.playerAnim.throwRemaining > 0,
      `Expected activeProjectiles > 0 or throwRemaining > 0 (proj=${throwState.activeProjectiles}, rem=${throwState.playerAnim.throwRemaining})`,
    );
    const rArmDeltaSigned = throwState.playerRig.rArm.x - idleRArmX;
    assert.ok(
      Math.abs(rArmDeltaSigned) > 0.25,
      `Expected RightArm X rotation change during throw > 0.25 rad (got ${rArmDeltaSigned.toFixed(3)})`,
    );
    const throwPath = path.join(OUT_DIR, 'protagonist_throw.png');
    await page.screenshot({ path: throwPath });
    console.log(
      `PASS: THROW state=${throwState.playerAnim.state} proj=${throwState.activeProjectiles} ` +
        `throwRem=${throwState.playerAnim.throwRemaining?.toFixed?.(3) ?? throwState.playerAnim.throwRemaining} ` +
        `drArmX=${rArmDeltaSigned.toFixed(3)} rArm=${fmtEuler(throwState.playerRig.rArm)} ` +
        `torso=${fmtEuler(throwState.playerRig.torso)} -> ${throwPath}`,
    );

    assert.equal(pageErrors.length, 0, `Page errors detected: ${JSON.stringify(pageErrors)}`);
    assert.equal(consoleErrors.length, 0, `Console errors detected: ${JSON.stringify(consoleErrors)}`);
    assert.equal(badHttp.length, 0, `HTTP >= 400 responses detected: ${JSON.stringify(badHttp)}`);
    console.log('PASS: 0 page errors, 0 console errors, 0 HTTP >= 400 responses');
    console.log('ALL LIVE PROTAGONIST ANIMATION CHECKS PASSED!');
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (server && server.exitCode === null) {
      server.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 300));
      if (server.exitCode === null) {
        server.kill('SIGKILL');
      }
      console.log('INFO: Preview server cleanly terminated.');
    }
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
