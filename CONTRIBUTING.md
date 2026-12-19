# Contributing to Clay Alchemist Dungeon

Thank you for helping improve **Clay Alchemist Dungeon**! Contributions to gameplay, UI/UX, documentation, audio, and sculpted Blender clay assets are all welcome.

## Local Development Setup

1. Fork and clone the repository:
   ```bash
   git clone https://github.com/Razsk/clay-alchemist-dungeon.git
   cd clay-alchemist-dungeon
   ```
2. Install dependencies and start the Vite dev server:
   ```bash
   npm install
   npm run dev
   ```
3. Open `http://127.0.0.1:4173/` in a WebGL2-capable browser.
   Useful QA query parameters:
   - `?seed=3129080500` — deterministic WFC dungeon layout
   - `?autostart=1&skipintro=1` — jump straight into gameplay
   - `?floor=3` — inspect Floor 3 (**Obsidian Vault** + **Kiln Overseer** boss)
   - `?blastroom=1&cam=room_blast` — inspect a demolished room with broken-wall ruins
   - `?alchemy=1` — open the Alchemy Station directly
   - `?debug=1` — show live `#debug-json` telemetry
   - `?clean=1` — hide all UI/HUD for clean screenshots

## Engineering & Asset Invariants

Please preserve these core invariants in all pull requests:

1. **Constant PointLight Pool (`11/11`):** Never dynamically add, remove, or toggle `.visible` on `THREE.PointLight`s at runtime (prevents WebGL shader recompilation stutters during room breaches). Use pooled lights from `src/game/lighting.js` or unlit glow sprites/emissive materials.
2. **Clean Capture Mode (`body.clean-capture`):** Any new HUD or overlay element must hide when `document.body.classList.contains('clean-capture')`.
3. **GLB Audit Standards:** Every model exported into `public/models/` must pass `python scripts/audit_glbs.py`:
   - Grounded (`min_y == 0.000 ± 0.035` for standing assets, `max_y == 0.000` for floor slabs)
   - Vertex attributes `PNU` (POSITION, NORMAL, TEXCOORD_0)
   - Triangle count `<= 14,000` tris per GLB
4. **JavaScript & Build Hygiene:** Run syntax checks and a production build before pushing:
   ```bash
   node --check src/main.js
   npm run build
   ```
5. **No Personal Paths or Secrets:** Keep scripts portable using repository-relative paths or environment variables. Never commit `.env` files, API keys, or intermediate `trailer/` renders.

## Pull Request Checklist

- [ ] Changes stay focused on a single feature or bug fix.
- [ ] `npm run build` exits cleanly with zero errors.
- [ ] If models were added or edited, `python scripts/audit_glbs.py` reports `failures=0`.
- [ ] UI or visual changes include a brief before/after note or screenshot.
- [ ] No console errors in live WebGL2 play (`consoleErrors: 0`).
