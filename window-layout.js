'use strict';

// All native coordinates are in Electron DIP units, including the work area.
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

/* layout.keep names the window edge that stays put while the window changes:
   'right' when a unit docks on the right (it pushes everything, and so the left
   edge, outward) and 'left' for the scientific unit. The top edge always stays.
   Without keep, the calculator's previous on-screen anchor is preserved. */
function planWindow({ before, content, area, minSize, layout }) {
  const frameW = Math.max(0, before.width - content.width);
  const frameH = Math.max(0, before.height - content.height);
  const maxW = Math.max(1, area.width - frameW);
  const maxH = Math.max(1, area.height - frameH);
  const scale = Math.min(clamp(layout.preferredScale, 0.05, 1), maxW / layout.width, maxH / layout.height);
  const width = clamp(Math.ceil(layout.width * scale) + frameW, Math.min(minSize[0], area.width), area.width);
  const height = clamp(Math.ceil(layout.height * scale) + frameH, Math.min(minSize[1], area.height), area.height);
  let x, y;
  if (layout.keep === 'right' || layout.keep === 'left') {
    x = layout.keep === 'right' ? before.x + before.width - width : before.x;
    y = before.y;
  } else {
    const cw = Math.max(1, width - frameW), ch = Math.max(1, height - frameH);
    const actualScale = Math.min(1, cw / layout.width, ch / layout.height);
    const nextAnchor = (cw - layout.width * actualScale) / 2 + layout.anchorX * actualScale;
    const nextAnchorY = (ch - layout.height * actualScale) / 2 + (layout.anchorY || 0) * actualScale;
    x = Number.isFinite(layout.previousAnchorX)
      ? before.x + layout.previousAnchorX - nextAnchor
      : before.x + (before.width - width) / 2;
    y = Number.isFinite(layout.previousAnchorY)
      ? before.y + layout.previousAnchorY - nextAnchorY
      : before.y;
  }
  return {
    x: Math.round(clamp(x, area.x, area.x + area.width - width)),
    y: Math.round(clamp(y, area.y, area.y + area.height - height)),
    width, height
  };
}

/* One frame of a planned change: both edges move on their own, so the edge that
   is meant to stay put never wobbles by a rounding pixel. */
function stepBounds(from, to, e) {
  const t = clamp(e, 0, 1);
  const edge = (a, b) => Math.round(a + (b - a) * t);
  const left = edge(from.x, to.x), right = edge(from.x + from.width, to.x + to.width);
  const top = edge(from.y, to.y), bottom = edge(from.y + from.height, to.y + to.height);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

module.exports = { planWindow, stepBounds };
