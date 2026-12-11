'use strict';
const videos = [...document.querySelectorAll('#video-results video')];
const toggleButton = document.querySelector('#toggle-videos');
const restartButton = document.querySelector('#restart-videos');
const status = document.querySelector('#playback-status');
let playing = true;
let ready = false;
let startTime = 0;
let pausedTime = 0;
let cycleDuration = 10;
let requestId = 0;

// Wait for every comparison so the entire gallery starts on the same frame.
const mediaReady = videos.map(video => {
  video.muted = true;
  video.pause();
  return new Promise(resolve => {
    if (video.readyState >= 3) { resolve(video); return; }
    video.addEventListener('canplay', () => resolve(video), { once: true });
    video.addEventListener('error', () => resolve(null), { once: true });
  });
});
const availableVideos = () => videos.filter(video => !video.error && video.readyState >= 1);
const currentTime = () => playing ? ((performance.now() - startTime) / 1000) % cycleDuration : pausedTime;

async function playAll(time) {
  const request = ++requestId;
  const playable = availableVideos();
  playable.forEach(video => { video.currentTime = time; });
  const results = await Promise.allSettled(playable.map(video => video.play()));
  if (request !== requestId) return;
  playing = true;
  startTime = performance.now() - time * 1000;
  toggleButton.textContent = 'Pause videos';
  status.textContent = results.length > 0 && results.every(result => result.status === 'rejected')
    ? 'Press Play videos to enable playback.' : '';
  if (results.length > 0 && results.every(result => result.status === 'rejected')) {
    playing = false;
    pausedTime = time;
    playable.forEach(video => video.pause());
    toggleButton.textContent = 'Play videos';
  }
}
Promise.all(mediaReady).then(loaded => {
  ready = true;
  const durations = loaded.filter(Boolean).map(video => video.duration).filter(Number.isFinite);
  cycleDuration = durations.length ? Math.min(...durations) : 10;
  if (playing) void playAll(0);
  else status.textContent = '';
});
toggleButton.addEventListener('click', () => {
  if (playing) {
    pausedTime = ready ? currentTime() : 0;
    playing = false;
    requestId++;
    videos.forEach(video => video.pause());
    toggleButton.textContent = 'Play videos';
    status.textContent = '';
  } else {
    playing = true;
    toggleButton.textContent = 'Pause videos';
    if (ready) void playAll(pausedTime);
  }
});
restartButton.addEventListener('click', () => {
  pausedTime = 0;
  playing = true;
  if (ready) void playAll(0);
});
// A single clock keeps every dataset and comparison aligned, including loops.
setInterval(() => {
  if (!ready || !playing) return;
  const target = currentTime();
  availableVideos().forEach(video => {
    const delta = Math.abs(video.currentTime - target);
    if (video.readyState >= 3 && Math.min(delta, Math.abs(delta - cycleDuration)) > 0.3) video.currentTime = target;
    if (video.paused) void video.play().catch(() => {});
  });
}, 750);

document.querySelector('#copy-bibtex').addEventListener('click', async () => {
  const citation = document.querySelector('#citation');
  const feedback = document.querySelector('#copy-status');
  try {
    await navigator.clipboard.writeText(citation.textContent);
    feedback.textContent = 'Citation copied.';
  } catch {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(citation);
    selection.removeAllRanges(); selection.addRange(range);
    feedback.textContent = 'Citation selected. Press Ctrl+C (or Command+C) to copy.';
  }
});


// ---------------------------------------------------------------- trajectory showcase
// One scene plays at a time; when it ends the track slides to the next scene and wraps around.
(() => {
  const root = document.querySelector('#traj');
  if (!root) return;
  const track = root.querySelector('.traj-track');
  const slides = [...root.querySelectorAll('.traj-slide')];
  const vids = slides.map(slide => slide.querySelector('video'));
  const tabs = [...root.querySelectorAll('.traj-tab')];
  const bars = tabs.map(tab => tab.querySelector('.traj-progress i'));
  const toggle = root.querySelector('#traj-toggle');
  const n = slides.length;
  let cur = 0, userPaused = false, visible = false;

  function sync() {
    const video = vids[cur];
    if (visible && !userPaused) video.play().catch(() => {});
    else video.pause();
    toggle.setAttribute('aria-pressed', String(userPaused));
    toggle.setAttribute('aria-label', userPaused ? 'Play' : 'Pause');
  }
  function show(i, focusTab) {
    i = (i + n) % n;
    vids[cur].pause();
    cur = i;
    track.style.transform = `translateX(${-100 * i}%)`;
    slides.forEach((slide, k) => { slide.classList.toggle('is-active', k === i); slide.setAttribute('aria-hidden', String(k !== i)); });
    tabs.forEach((tab, k) => { tab.setAttribute('aria-selected', String(k === i)); tab.tabIndex = k === i ? 0 : -1; });
    bars.forEach((bar, k) => { bar.style.transform = `scaleX(${k < i ? 1 : 0})`; });
    try { vids[i].currentTime = 0; } catch { /* metadata not loaded yet */ }
    vids[i].preload = 'auto';
    vids[(i + 1) % n].preload = 'auto';     // warm the next scene so the hand-over is seamless
    if (focusTab) tabs[i].focus();
    sync();
  }
  vids.forEach((video, k) => {
    video.muted = true;
    video.addEventListener('ended', () => { if (k === cur) show(cur + 1); });
  });
  (function tick() {
    const video = vids[cur];
    if (visible && video.duration) bars[cur].style.transform = `scaleX(${Math.min(1, video.currentTime / video.duration)})`;
    requestAnimationFrame(tick);
  })();
  tabs.forEach((tab, k) => tab.addEventListener('click', () => show(k)));
  root.querySelector('.traj-tabs').addEventListener('keydown', event => {
    if (event.key === 'ArrowRight') { event.preventDefault(); show(cur + 1, true); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); show(cur - 1, true); }
  });
  root.querySelector('#traj-prev').addEventListener('click', () => show(cur - 1));
  root.querySelector('#traj-next').addEventListener('click', () => show(cur + 1));
  toggle.addEventListener('click', () => { userPaused = !userPaused; sync(); });
  // swipe on touch screens
  let x0 = null;
  const viewport = root.querySelector('.traj-viewport');
  viewport.addEventListener('pointerdown', event => { x0 = event.clientX; });
  viewport.addEventListener('pointerup', event => {
    if (x0 === null) return;
    const dx = event.clientX - x0; x0 = null;
    if (Math.abs(dx) > 50) show(cur + (dx < 0 ? 1 : -1));
  });
  // play only while the showcase is on screen
  new IntersectionObserver(entries => { visible = entries[0].isIntersecting; sync(); }, { threshold: 0.25 }).observe(root);
  show(0);
})();
