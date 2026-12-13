'use strict';

// All native coordinates are in Electron DIP units, including the work area.
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

function planWindow({ before, content, area, minSize, layout }) {
  const frameW = Math.max(0, before.width - content.width);
  const frameH = Math.max(0, before.height - content.height);
  const maxW = Math.max(1, area.width - frameW);
  const maxH = Math.max(1, area.height - frameH);
  const scale = Math.min(clamp(layout.preferredScale, 0.05, 1), maxW / layout.width, maxH / layout.height);
  const width = clamp(Math.ceil(layout.width * scale) + frameW, Math.min(minSize[0], area.width), area.width);
  const height = clamp(Math.ceil(layout.height * scale) + frameH, Math.min(minSize[1], area.height), area.height);
  const cw = Math.max(1, width - frameW), ch = Math.max(1, height - frameH);
  const actualScale = Math.min(1, cw / layout.width, ch / layout.height);
  const nextAnchor = (cw - layout.width * actualScale) / 2 + layout.anchorX * actualScale;
  const nextAnchorY = (ch - layout.height * actualScale) / 2 + (layout.anchorY || 0) * actualScale;
  const x = Number.isFinite(layout.previousAnchorX)
    ? before.x + layout.previousAnchorX - nextAnchor
    : before.x + (before.width - width) / 2;
  const y = Number.isFinite(layout.previousAnchorY)
    ? before.y + layout.previousAnchorY - nextAnchorY
    : before.y;
  return {
    x: Math.round(clamp(x, area.x, area.x + area.width - width)),
    y: Math.round(clamp(y, area.y, area.y + area.height - height)),
    width, height
  };
}

module.exports = { planWindow };
