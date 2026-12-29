// The small panel with draw calls and frames per second, and the switch to compare.
export function createStats(renderer, setInstanced) {
  const panel = document.getElementById('stats');
  const button = document.getElementById('compare');
  const cells = { false: ['single-calls', 'single-fps'], true: ['instanced-calls', 'instanced-fps'] };
  let instanced = true, frames = 0, since = performance.now();
  const results = { false: null, true: null };

  function change() {
    instanced = !instanced;
    setInstanced(instanced);
    button.textContent = instanced ? 'Draw one by one' : 'Draw each kind in one go';
    panel.dataset.mode = instanced ? 'instanced' : 'single';
    frames = -2; // skip the slow first pictures after a change
  }
  button.addEventListener('click', change);
  document.getElementById('hide').addEventListener('click', () => { panel.hidden = true; });
  window.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey) panel.hidden = !panel.hidden; });

  return {
    results, change,
    frame(now) {
      frames++;
      if (frames <= 0) { since = now; return; }
      if (now - since < 1000) return;
      const fps = (frames * 1000) / (now - since);
      const calls = renderer.info.render.calls;
      results[instanced] = { calls, fps, triangles: renderer.info.render.triangles };
      document.getElementById(cells[instanced][0]).textContent = calls.toLocaleString('en');
      document.getElementById(cells[instanced][1]).textContent = fps < 10 ? fps.toFixed(1) : Math.round(fps);
      frames = 0;
      since = now;
    },
  };
}
