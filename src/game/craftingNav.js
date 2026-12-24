/**
 * Pure 2D grid navigation and smart focus helpers for the Alchemy Station crafting modal.
 */

function isAffordable(el) {
  return Boolean(el && el.getAttribute?.('aria-disabled') !== 'true');
}

/**
 * Detect whether the crafting recipe grid is laid out in 2 columns or 1 column.
 */
export function detectCraftGridColumns(recipeEls) {
  if (!recipeEls || recipeEls.length < 2) return 1;
  const r0 = recipeEls[0]?.getBoundingClientRect?.();
  const r1 = recipeEls[1]?.getBoundingClientRect?.();
  if (!r0 || !r1 || r0.width <= 0 || r1.width <= 0) return 2;
  const tol = Math.max(8, Math.min(r0.height, r1.height) * 0.5);
  return Math.abs(r0.top - r1.top) < tol ? 2 : 1;
}

/**
 * Choose the initial focus element when opening the Alchemy Station modal:
 * - Refresh button if any potion is on cooldown and Refresh is affordable
 * - Otherwise first affordable recipe
 * - Otherwise first recipe (or Refresh if no recipes)
 */
export function pickInitialAlchemyFocus({ refreshEl = null, recipeEls = [], hasActiveCooldown = false } = {}) {
  if (hasActiveCooldown && isAffordable(refreshEl)) {
    return { element: refreshEl, col: 0 };
  }
  const affordableIdx = recipeEls.findIndex((el) => isAffordable(el));
  if (affordableIdx !== -1) {
    return { element: recipeEls[affordableIdx], col: affordableIdx % 2 };
  }
  if (recipeEls[0]) {
    return { element: recipeEls[0], col: 0 };
  }
  return { element: refreshEl || null, col: 0 };
}

/**
 * Compute next focused element for directional D-pad / L-stick and LB/RB quick-jump
 * actions inside the Alchemy Station modal.
 */
export function computeAlchemyNavNext({
  actionType,
  activeEl = null,
  refreshEl = null,
  recipeEls = [],
  cols = 2,
  rememberedCol = 0,
} = {}) {
  const gridCols = Math.max(1, cols);
  const safeCol = Math.max(0, Math.min(gridCols - 1, rememberedCol));

  // LB / RB: cycle exclusively through affordable recipes
  if (actionType === 'tabPrev' || actionType === 'tabNext') {
    const affordableIndices = [];
    for (let i = 0; i < recipeEls.length; i++) {
      if (isAffordable(recipeEls[i])) affordableIndices.push(i);
    }
    if (affordableIndices.length === 0) {
      return { element: null, col: safeCol, moved: false };
    }
    const curIdx = recipeEls.indexOf(activeEl);
    let targetIdx;
    if (curIdx === -1) {
      targetIdx = actionType === 'tabNext'
        ? affordableIndices[0]
        : affordableIndices[affordableIndices.length - 1];
    } else {
      const dir = actionType === 'tabNext' ? 1 : -1;
      const n = recipeEls.length;
      targetIdx = curIdx;
      for (let step = 1; step <= n; step++) {
        const cand = (curIdx + dir * step + n) % n;
        if (isAffordable(recipeEls[cand])) {
          targetIdx = cand;
          break;
        }
      }
      if (targetIdx === curIdx) {
        return { element: activeEl, col: curIdx % gridCols, moved: false };
      }
    }
    return { element: recipeEls[targetIdx], col: targetIdx % gridCols, moved: true };
  }

  if (actionType !== 'up' && actionType !== 'down' && actionType !== 'left' && actionType !== 'right') {
    return { element: activeEl, col: safeCol, moved: false };
  }

  const recipeIdx = recipeEls.indexOf(activeEl);

  // No active element or focus outside Refresh / recipes (e.g. close button)
  if (activeEl !== refreshEl && recipeIdx === -1) {
    if (actionType === 'up' && recipeEls.length > 0) {
      const lastRowStart = Math.floor((recipeEls.length - 1) / gridCols) * gridCols;
      const idx = Math.min(recipeEls.length - 1, lastRowStart + safeCol);
      return { element: recipeEls[idx], col: idx % gridCols, moved: true };
    }
    const target = refreshEl || recipeEls[0] || null;
    return { element: target, col: 0, moved: Boolean(target && target !== activeEl) };
  }

  // On Refresh button
  if (activeEl === refreshEl) {
    if (actionType === 'left' || actionType === 'right') {
      return { element: refreshEl, col: safeCol, moved: false };
    }
    if (actionType === 'down') {
      if (recipeEls.length > 0) {
        const idx = Math.min(safeCol, Math.min(gridCols, recipeEls.length) - 1);
        return { element: recipeEls[idx], col: idx % gridCols, moved: true };
      }
      return { element: refreshEl, col: safeCol, moved: false };
    }
    // up: wrap to bottom row at safeCol (skipping close button since B closes)
    if (recipeEls.length > 0) {
      const lastRowStart = Math.floor((recipeEls.length - 1) / gridCols) * gridCols;
      const idx = Math.min(recipeEls.length - 1, lastRowStart + safeCol);
      return { element: recipeEls[idx], col: idx % gridCols, moved: true };
    }
    return { element: refreshEl, col: safeCol, moved: false };
  }

  // Inside recipe grid
  const row = Math.floor(recipeIdx / gridCols);
  const col = recipeIdx % gridCols;
  const numRows = Math.ceil(recipeEls.length / gridCols);

  if (actionType === 'left' || actionType === 'right') {
    if (gridCols <= 1) {
      return { element: activeEl, col: 0, moved: false };
    }
    const rowStart = row * gridCols;
    const rowLen = Math.min(gridCols, recipeEls.length - rowStart);
    if (rowLen <= 1) {
      return { element: activeEl, col, moved: false };
    }
    const nextCol = (col + (actionType === 'right' ? 1 : -1) + rowLen) % rowLen;
    return { element: recipeEls[rowStart + nextCol], col: nextCol, moved: true };
  }

  if (actionType === 'down') {
    if (row < numRows - 1) {
      const nextIdx = Math.min(recipeEls.length - 1, (row + 1) * gridCols + col);
      return { element: recipeEls[nextIdx], col: nextIdx % gridCols, moved: true };
    }
    if (refreshEl) {
      return { element: refreshEl, col, moved: true };
    }
    const wrapIdx = Math.min(col, recipeEls.length - 1);
    return { element: recipeEls[wrapIdx], col: wrapIdx % gridCols, moved: wrapIdx !== recipeIdx };
  }

  // up
  if (row > 0) {
    const prevIdx = Math.min(recipeEls.length - 1, (row - 1) * gridCols + col);
    return { element: recipeEls[prevIdx], col: prevIdx % gridCols, moved: true };
  }
  if (refreshEl) {
    return { element: refreshEl, col, moved: true };
  }
  const lastRowStart = Math.floor((recipeEls.length - 1) / gridCols) * gridCols;
  const wrapIdx = Math.min(recipeEls.length - 1, lastRowStart + col);
  return { element: recipeEls[wrapIdx], col: wrapIdx % gridCols, moved: wrapIdx !== recipeIdx };
}
