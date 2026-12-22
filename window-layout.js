'use strict';
/* Where the desk stands on the clear sheet the window spreads over its display.
   Shared by the page (window.NoamLayout) and the tests (require). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NoamLayout = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

  /* frame: the desk's rectangle now (null at start-up); area: the sheet's size;
     layout: the size everything needs at scale 1; keep: the edge that stays put,
     'right' when a unit docks on the right (it pushes everything, and so the left
     edge, outward) and 'left' for the scientific unit. The top edge always stays.
     The desk never leaves the sheet: an edge that would gives way instead.
     home: where the person put the desk. A desk pushed up off it by something
     growing (the expanded display) goes back down to it once there is room.
     pin: { lx, sx }, a point of the layout (lx, at scale 1) that stays at sx on the
     sheet. Closing a unit, what stays on the desk stays where it is on screen. */
  function planFrame({ frame, area, layout, keep, preferredScale = 1, home = null, pin = null }) {
    const s = Math.max(0.05, Math.min(clamp(preferredScale, 0.05, 1), area.w / layout.width, area.h / layout.height));
    const w = layout.width * s, h = layout.height * s;
    let x, y;
    if (!frame) { x = (area.w - w) / 2; y = (area.h - h) * 0.42; }
    else {
      x = pin ? pin.sx - pin.lx * s
        : keep === 'right' ? frame.x + frame.w - w : keep === 'left' ? frame.x : frame.x + (frame.w - w) / 2;
      y = home && Number.isFinite(home.y) ? home.y : frame.y;
    }
    return { x: Math.round(clamp(x, 0, area.w - w)), y: Math.round(clamp(y, 0, area.h - h)), w, h, s };
  }

  // Keeps a desk that was moved or whose display changed inside the sheet.
  function containFrame(frame, area) {
    return { ...frame, x: Math.round(clamp(frame.x, 0, area.w - frame.w)), y: Math.round(clamp(frame.y, 0, area.h - frame.h)) };
  }

  // Whether a point on screen is more than `margin` beyond the edge of the sheet.
  function pastEdge(point, sheet, margin = 0) {
    return !!sheet && (point.x < sheet.x - margin || point.x >= sheet.x + sheet.width + margin
      || point.y < sheet.y - margin || point.y >= sheet.y + sheet.height + margin);
  }

  return { planFrame, containFrame, pastEdge };
});
