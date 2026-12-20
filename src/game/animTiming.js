let smoothAnimation = false;

export const FPS_STOP_MOTION = 12;

export function isSmoothAnimation() {
  return smoothAnimation;
}

export function setSmoothAnimation(flag) {
  smoothAnimation = Boolean(flag);
}

/** Quantize time to 12 fps in stop-motion mode, or pass through smoothly in 60 fps mode. */
export function quantizeTime(t, fps = FPS_STOP_MOTION) {
  const safe = Math.max(0, t);
  if (smoothAnimation) return safe;
  return Math.floor(safe * fps) / fps;
}

/** Quantize a continuous value into discrete steps in stop-motion mode, or pass through smoothly. */
export function quantizeSteps(value, steps) {
  if (smoothAnimation) return value;
  return Math.floor(value * steps) / steps;
}
