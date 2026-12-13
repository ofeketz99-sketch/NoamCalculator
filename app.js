const calc = new RetroCalc.Calculator();
const stage = document.getElementById('stage');
const sciencePanel = document.getElementById('scientific-panel');
const display = document.getElementById('display');
const expression = document.getElementById('expression');
const angleIndicator = document.getElementById('angle-indicator');
const angleToggle = document.getElementById('angle-toggle');
const modeToggle = document.getElementById('science-toggle');
const modeLabel = document.getElementById('mode-label');

const segmentPaths = [
  '7,3 31,3 27,7 11,7', '32,5 36,9 36,31 32,35 29,31 29,10',
  '32,37 36,41 36,63 32,67 29,63 29,42', '7,65 31,65 27,69 11,69',
  '4,37 8,41 8,63 4,67 1,63 1,42', '4,5 8,10 8,31 4,35 1,31 1,9',
  '7,34 31,34 27,38 11,38'
];
const segmentMap = { '0':[0,1,2,3,4,5], '1':[1,2], '2':[0,1,6,4,3], '3':[0,1,6,2,3], '4':[5,6,1,2], '5':[0,5,6,2,3], '6':[0,5,6,4,2,3], '7':[0,1,2], '8':[0,1,2,3,4,5,6], '9':[0,1,2,3,5,6], '-':[6], 'E':[0,5,6,4,3], 'e':[0,5,6,4,3], 'r':[4,6], 'o':[6,4,2,3], ' ' :[] };
function makeDigit(character) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 40 72');
  svg.setAttribute('class', character === '.' ? 'led-decimal' : 'led-digit');
  svg.setAttribute('aria-hidden', 'true');
  if (character === '.') {
    const circle = document.createElementNS(svg.namespaceURI, 'circle');
    circle.setAttribute('cx', '19'); circle.setAttribute('cy', '65'); circle.setAttribute('r', '4'); circle.setAttribute('class', 'segment on'); svg.appendChild(circle);
  } else {
    for (let i = 0; i < 7; i++) {
      const p = document.createElementNS(svg.namespaceURI, 'polygon');
      p.setAttribute('points', segmentPaths[i]);
      p.setAttribute('class', 'segment ' + ((segmentMap[character] || []).includes(i) ? 'on' : 'off'));
      svg.appendChild(p);
    }
  }
  return svg;
}
function render() {
  const value = calc.error ? 'Error' : calc.value;
  expression.textContent = calc.error ? calc.error.toUpperCase() : (calc.finished ? calc.history : calc.expression);
  angleIndicator.textContent = calc.angle;
  angleToggle.classList.toggle('is-rad', calc.angle === 'RAD');
  angleToggle.innerHTML = calc.angle === 'DEG' ? 'DEG <span>↔</span> RAD' : 'RAD <span>↔</span> DEG';
  const textMode = value.length > 12 || /e[+-]?\d/i.test(value);
  if (textMode) display.textContent = value;
  else display.replaceChildren(...Array.from(value, makeDigit));
  display.setAttribute('aria-label', value);
  display.classList.toggle('text-mode', textMode);
}
function press(key, button) {
  calc.press(key);
  render();
  if (button) { button.classList.add('pressed'); setTimeout(() => button.classList.remove('pressed'), 100); }
}
document.querySelectorAll('[data-key]').forEach(button => button.addEventListener('click', () => press(button.dataset.key, button)));
const keyMap = { '/':'÷', '*':'×', '-':'−', '+':'+', 'Enter':'=', '=':'=', 'Backspace':'BACK', 'Delete':'CE', 'Escape':'AC', ',':'.', '%':'%', '(':'(', ')':')', '^':'^' };
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = /^[0-9.]$/.test(event.key) ? event.key : keyMap[event.key];
  if (!key) return;
  event.preventDefault();
  press(key, document.querySelector(`[data-key="${CSS.escape(key)}"]`));
});
modeToggle.addEventListener('click', () => {
  const enabled = !stage.classList.contains('expanded');
  stage.classList.toggle('expanded', enabled);
  sciencePanel.inert = !enabled;
  modeToggle.setAttribute('aria-expanded', String(enabled));
  modeLabel.textContent = enabled ? 'STANDARD MODE' : 'SCIENTIFIC MODE';
  window.desktop?.scientificMode(enabled);
});
document.getElementById('copy-button').addEventListener('click', event => {
  const value = calc.value;
  if (calc.error) return;
  window.desktop?.copyResult(value);
  const original = event.currentTarget.textContent;
  event.currentTarget.textContent = 'COPIED ✓';
  setTimeout(() => event.currentTarget.textContent = original, 1300);
});
render();
