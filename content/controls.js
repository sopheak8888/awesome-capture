// Recording controls inside the web page: countdown, control bar, drawing layer, camera bubble.
// The service worker sets window.__acOpts before it injects this file.
(() => {
  const opts = window.__acOpts || {};
  window.__acCleanup?.();

  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
<style>
  * { box-sizing: border-box; font: 13px system-ui, sans-serif; }
  canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; }
  canvas.on { pointer-events: auto; cursor: crosshair; }
  #count { position: fixed; inset: 0; display: none; place-items: center; background: rgba(0,0,0,.35);
    color: #fff; font-size: 120px; font-weight: 700; }
  #bar { position: fixed; left: 16px; bottom: 16px; display: flex; gap: 4px; align-items: center; padding: 6px;
    background: #1d1d1f; color: #fff; border-radius: 10px; pointer-events: auto; box-shadow: 0 4px 16px rgba(0,0,0,.3); }
  #bar.hide { display: none; }
  button { all: unset; cursor: pointer; padding: 6px 9px; border-radius: 6px; color: #fff; }
  button:hover, button:focus-visible { background: #3a3a3c; }
  button.on { background: #0a84ff; }
  #dot { width: 10px; height: 10px; border-radius: 50%; background: #ff453a; margin: 0 4px; }
  #dot.paused { background: #ffd60a; }
  #time { min-width: 52px; font-variant-numeric: tabular-nums; }
  #cam { position: fixed; right: 24px; bottom: 24px; width: 180px; height: 180px; border-radius: 50%;
    overflow: hidden; pointer-events: auto; box-shadow: 0 4px 16px rgba(0,0,0,.35); display: none; }
  #cam iframe { width: 100%; height: 100%; border: 0; }
  #grip { position: absolute; inset: 0; cursor: move; }
</style>
<canvas id="draw"></canvas>
<div id="count" role="status" aria-live="assertive"></div>
<div id="cam"><iframe allow="camera" title="Camera"></iframe><div id="grip"></div></div>
<div id="bar" role="toolbar" aria-label="Recording controls">
  <span id="dot"></span><span id="time">00:00</span>
  <button id="pause">Pause</button>
  <button id="stop">Stop</button>
  <button id="restart">Restart</button>
  <button id="cancel">Delete</button>
  <button id="pen" aria-pressed="false">Draw</button>
  <button id="clear">Clear</button>
</div>`;
  document.documentElement.appendChild(host);
  const $ = id => root.getElementById(id);

  const send = cmd => chrome.runtime.sendMessage({ target: 'offscreen', cmd }).catch(() => {});
  let state = 'ready', base = 0, since = performance.now();

  // ---- Timer and buttons ----
  const fmt = ms => {
    const s = Math.floor(ms / 1000), h = Math.floor(s / 3600);
    const mmss = `${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    return h ? `${h}:${mmss}` : mmss;
  };
  const tick = () => { $('time').textContent = fmt(base + (state === 'recording' ? performance.now() - since : 0)); };
  const timer = setInterval(tick, 500);
  const render = () => {
    $('pause').textContent = state === 'paused' ? 'Resume' : 'Pause';
    $('dot').classList.toggle('paused', state !== 'recording');
    tick();
  };
  $('pause').onclick = () => send(state === 'paused' ? 'resume' : 'pause');
  $('stop').onclick = () => send('stop');
  $('restart').onclick = () => send('restart');
  $('cancel').onclick = () => send('cancel');
  if (opts.bar === false) $('bar').classList.add('hide');

  // ---- Drawing on the page ----
  const cv = $('draw'), ctx = cv.getContext('2d');
  const fit = () => {
    const keep = cv.width ? ctx.getImageData(0, 0, cv.width, cv.height) : null;
    cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio;
    if (keep) ctx.putImageData(keep, 0, 0);
  };
  fit();
  addEventListener('resize', fit);
  let last = null;
  cv.onpointerdown = e => { last = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = e => {
    if (!last) return;
    const d = devicePixelRatio;
    Object.assign(ctx, { strokeStyle: '#ff3b30', lineWidth: 4 * d, lineCap: 'round', lineJoin: 'round' });
    ctx.beginPath(); ctx.moveTo(last[0] * d, last[1] * d); ctx.lineTo(e.clientX * d, e.clientY * d); ctx.stroke();
    last = [e.clientX, e.clientY];
  };
  cv.onpointerup = () => { last = null; };
  $('pen').onclick = () => {
    const on = cv.classList.toggle('on');
    $('pen').classList.toggle('on', on);
    $('pen').setAttribute('aria-pressed', on);
  };
  $('clear').onclick = () => ctx.clearRect(0, 0, cv.width, cv.height);

  // ---- Camera bubble ----
  if (opts.cam && opts.mode !== 'camera') {
    $('cam').style.display = 'block';
    root.querySelector('iframe').src = chrome.runtime.getURL('camera.html');
    let drag = null;
    $('grip').onpointerdown = e => {
      const r = $('cam').getBoundingClientRect();
      drag = [e.clientX - r.left, e.clientY - r.top];
      $('grip').setPointerCapture(e.pointerId);
    };
    $('grip').onpointermove = e => {
      if (!drag) return;
      Object.assign($('cam').style, { left: `${e.clientX - drag[0]}px`, top: `${e.clientY - drag[1]}px`, right: 'auto', bottom: 'auto' });
    };
    $('grip').onpointerup = () => { drag = null; };
  }

  // ---- Messages from the service worker ----
  const onMsg = m => {
    if (m.cmd === 'ac-close') window.__acCleanup();
    if (m.cmd === 'rec-state') { state = m.state; base = m.elapsed; since = performance.now(); render(); }
  };
  chrome.runtime.onMessage.addListener(onMsg);
  window.__acCleanup = () => {
    clearInterval(timer);
    removeEventListener('resize', fit);
    chrome.runtime.onMessage.removeListener(onMsg);
    host.remove();
    delete window.__acCleanup;
  };

  // ---- Countdown, then start ----
  render();
  if (opts.countdown) {
    const c = $('count');
    c.style.display = 'grid';
    let n = 3;
    c.textContent = n;
    const step = setInterval(() => {
      if (--n > 0) { c.textContent = n; return; }
      clearInterval(step);
      c.style.display = 'none';
      // Wait one frame so the countdown is not in the first video frame.
      requestAnimationFrame(() => setTimeout(() => send('begin'), 50));
    }, 1000);
  }
})();
