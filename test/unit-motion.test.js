const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const source = app.slice(app.indexOf('  const impacts = new Map();'), app.indexOf('  // One native bounds change'));
function setup() {
  const motions = new Map(), calm = { matches: false }, stage = { offsetWidth: 1100 };
  const view = { scale: 1 }, pendingFit = { width: 1100 }, window = { innerWidth: 700 };
  let x = 0, angle = 0;
  const all = [];
  const animate = (frames, options) => {
    const motion = { currentTime: 0, cancelled: false, cancel() { this.cancelled = true; }, finished: new Promise(() => {}) };
    all.push({ frames, options, motion });
    return motion;
  };
  const machine = { offsetLeft: 420, offsetWidth: 600, animate };
  const getComputedStyle = () => ({ transform: 'matrix' });
  class Matrix { constructor() { this.m41 = x; this.m11 = Math.cos(angle); this.m12 = Math.sin(angle); } }
  const api = new Function('motions','calm','stage','view','pendingFit','window','machine','getComputedStyle','DOMMatrixReadOnly',
    source + 'return {moveUnit,dockingProfile};')(motions,calm,stage,view,pendingFit,window,machine,getComputedStyle,Matrix);
  return { ...api, all, calm, current: (v,a=0) => { x=v; angle=a; },
    left: { offsetLeft: 30, offsetWidth: 376, animate },
    right: { offsetLeft: 1056, offsetWidth: 500, animate },
    book: { offsetLeft: 1586, offsetWidth: 674, animate } };
}
test('units arrive from their own side, touch the neighbor, and settle', () => {
  for (const side of ['left','right']) {
    const s = setup(), dir = side === 'left' ? -1 : 1;
    const p = s.dockingProfile(side, 500, dir*500, dir, 14, true);
    assert.equal(p.frames.length, 6);
    const xs = p.frames.map(f => Number(f.transform.match(/translate3d\(([-.\d]+)/)[1]));
    assert.equal(xs[0],dir*500);
    assert.equal(xs[2],-dir*14);
    assert.ok(xs[3]*dir < -14 && xs[4]*dir > 0);
    assert.equal(xs[5],0);
    assert.equal(p.frames[2].offset,p.hit);
  }
});
test('both sides transfer a small impact to the neighboring housing at contact', () => {
  for (const side of ['left','right']) {
    const s=setup();
    s.moveUnit(s[side],side,true);
    const [unit,body]=s.all;
    assert.ok(unit.frames[0].transform.includes('rotate('));
    assert.equal(body.options.delay,unit.options.duration*.76);
    assert.equal(body.options.composite,'add');
    assert.equal(body.options.fill,'none');
    assert.ok(body.frames[1].transform.includes(side === 'left' ? '5.200px' : '-3.250px'));
  }
});
test('the book docks against an open notebook instead of reaching through it', () => {
  const s = setup();
  s.moveUnit(s.book, 'right', true, () => {}, s.right, 'book');
  const [book, notebookImpact] = s.all;
  const x = Number(book.frames[2].transform.match(/translate3d\(([-.\d]+)/)[1]);
  assert.equal(x, -30);
  assert.equal(notebookImpact.options.delay, book.options.duration * .76);
  assert.ok(notebookImpact.frames[1].transform.includes('-4.550px'));
});
test('reverse before collision starts from live position and cancels the pending kick', () => {
  const s=setup(); s.moveUnit(s.right,'right',true); s.current(125,.01);
  s.moveUnit(s.right,'right',false);
  assert.equal(s.all[0].motion.cancelled,true);
  assert.equal(s.all[1].motion.cancelled,true);
  assert.match(s.all[2].frames[0].transform,/125\.000px/);
  assert.equal(s.all.length,3);
});
test('reverse after collision lets the body recoil finish', () => {
  const s=setup(); s.moveUnit(s.left,'left',true);
  s.all[1].motion.currentTime=s.all[1].options.delay+10;
  s.current(-4); s.moveUnit(s.left,'left',false);
  assert.equal(s.all[1].motion.cancelled,false);
});
test('reduced motion skips both the slide and collision', () => {
  const s=setup(); s.calm.matches=true; let done=false;
  s.moveUnit(s.left,'left',true,()=>{done=true});
  assert.equal(done,true); assert.equal(s.left.inert,false); assert.equal(s.all.length,0);
});
