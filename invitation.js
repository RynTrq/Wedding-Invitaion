'use strict';

const invitation = document.querySelector('.invitation');
const scene = document.querySelector('.scene');
const opening = document.querySelector('#opening');
const lighting = document.querySelector('#lighting');
const entranceVideo = document.querySelector('#scrub');
const turnVideo = document.querySelector('#turn-video');
const skipTurn = document.querySelector('#skip-turn');
const hallVideo = document.querySelector('#hall-video');
let scrub = entranceVideo;
const phoneSized = matchMedia('(pointer: coarse)').matches &&
  Math.min(window.innerWidth, window.innerHeight) <= 600;
let efficientVideo = false;
let indexedPlayback = phoneSized && typeof VideoDecoder !== 'undefined';
navigator.mediaCapabilities?.decodingInfo({
  type: 'file',
  video: {contentType: 'video/mp4; codecs="hvc1.1.6.L123.B0"',
    width: 900, height: 1600, bitrate: 8000000, framerate: 50}
}).then(info => {
  efficientVideo = info.supported && info.smooth && info.powerEfficient;
}).catch(() => {});

function setVideoSource(video) {
  const sources = video.dataset;
  video.src = (phoneSized && efficientVideo && sources.mobileCompact) ||
    (phoneSized && sources.mobile) || (efficientVideo && sources.compact) || sources.src;
}
function tryAlternateVideo(video) {
  const source = video.getAttribute('src');
  for (const key of ['mobileCompact', 'mobile', 'compact']) {
    if (source !== video.dataset[key]) continue;
    delete video.dataset[key];
    setVideoSource(video);
    return true;
  }
  return false;
}
const frame = document.querySelector('#frame');
const chapter = document.querySelector('#chapter');
const lantern = document.querySelector('#lantern');
const turn = document.querySelector('#turn');
const feedback = document.querySelector('#feedback');
const announcement = document.querySelector('#announcement');
const calendar = document.querySelector('#calendar');
const pages = [document.querySelector('#date-stone'), document.querySelector('#venue-stone')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const fps = 50;
const courtyard = 1267;
const hall = courtyard + 1;
const hallOffset = 1265;
const stairs = hall + 188;
const end = hall + 1505;
const bookStill = hall + 876;
const stills = [[0,'lit-entrance'],[244,'blessing'],[390,'invitation'],[770,'open-doors'],
  [courtyard,'courtyard'],[bookStill,'hall'],[end,'balcony']];

let phase = 'welcome';
let unlocked = false;
let stillMode = false;
let presented = -1;
let seeking = null;
let easedFrame = 0;
let lastSeekUpdate = 0;
let lastLightTime = 0;
let waitingForJourney = false;
let turnRequested = false;
let turnStarting = false;
let turnAttempt = 0;
let tick = 0;
let watchdog;
let loadingMessage;
let context;
let stillRequest = 0;
let currentStill = -1;
let swipe;
let wheelTravel = 0;
let lastWheel = 0;

history.scrollRestoration = 'manual';
function setPhase(next) {
  phase = next;
  invitation.dataset.phase = next;
}
function scrollDistance() { return Math.max(1, invitation.scrollHeight - invitation.clientHeight); }
function scrollIndex() {
  return Math.max(0, Math.min(unlocked ? end : courtyard,
    Math.round(invitation.scrollTop / scrollDistance() * (unlocked ? end : courtyard))));
}
function moveTo(index) {
  easedFrame = index;
  invitation.scrollTo(0, Math.round(scrollDistance() * index / (unlocked ? end : courtyard)));
}
function clearWatch() {
  clearTimeout(watchdog);
  clearTimeout(loadingMessage);
  feedback.hidden = true;
}
function guard(callback, timeout = 30000) {
  clearWatch();
  loadingMessage = setTimeout(() => {
    feedback.textContent = 'Loading the palace…';
    feedback.hidden = false;
  }, 1200);
  watchdog = setTimeout(callback, timeout);
}
function setPages(index) {
  const shapes = bookPages[index - hall - firstBookFrame];
  pages.forEach((page, side) => {
    const coords = shapes?.[side];
    if (page.hidden === Boolean(coords)) page.hidden = !coords;
    if (!coords) return;
    const xs = coords.filter((_, i) => i % 2 === 0);
    const ys = coords.filter((_, i) => i % 2 === 1);
    const left = Math.min(...xs), top = Math.min(...ys);
    const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
    Object.assign(page.style, {
      left: left / 9 + '%', top: top / 16 + '%',
      width: width / 9 + '%', height: height / 16 + '%'
    });
    const points = xs.map((x, i) =>
      `${100 * (x - left) / width}% ${100 * (ys[i] - top) / height}%`);
    page.style.clipPath = `polygon(${points.join(',')})`;
  });
}
function controls(index, imageIndex = index) {
  const atGate = !unlocked && index === courtyard;
  if (atGate && turn.hidden) announcement.textContent = 'Swipe right or tap to enter the hall.';
  if (turn.hidden === atGate) turn.hidden = !atGate;
  if (!atGate) { wheelTravel = 0; skipTurn.hidden = true; }
  setPages(imageIndex);
}
function paint(index, decoded) {
  if (!context || (!decoded && scrub.readyState < 2)) return false;
  const width = decoded ? decoded.displayWidth : scrub.videoWidth;
  const height = decoded ? decoded.displayHeight : scrub.videoHeight;
  if (frame.width !== width || frame.height !== height) {
    frame.width = width;
    frame.height = height;
  }
  context.drawImage(decoded || scrub, 0, 0);
  frame.classList.add('has-image');
  scrub.classList.remove('gliding');
  lighting.classList.remove('is-playing');
  palaceSound.cross(presented / fps, index / fps);
  presented = index;
  frame.dataset.index = String(index);
  controls(index);
  return true;
}
async function showStill(index) {
  let closest = 0;
  for (let i = 1; i < stills.length; i++) {
    if (Math.abs(index - stills[i][0]) < Math.abs(index - stills[closest][0])) closest = i;
  }
  const [actual, name] = stills[closest];
  const token = ++stillRequest;
  if (closest !== currentStill) {
    const image = new Image();
    image.src = `assets/${name}.webp`;
    try { await image.decode(); } catch {
      if (token === stillRequest) { feedback.textContent = 'This scene could not load.'; feedback.hidden = false; }
      return;
    }
    if (token !== stillRequest) return;
    chapter.src = image.src;
    chapter.hidden = false;
    opening.hidden = true;
    frame.classList.remove('has-image');
    currentStill = closest;
  }
  feedback.hidden = true;
  presented = index;
  controls(index, actual);
}
function useStills() {
  if (phase === 'welcome' || stillMode) return;
  clearWatch();
  const index = phase === 'lighting' ? 0 : Math.max(0, presented);
  seeking = null;
  phoneFrames.clear();
  turnRequested = false;
  stillMode = true;
  scrub.pause();
  scrub.classList.remove('gliding');
  lighting.pause();
  lighting.classList.remove('is-playing');
  for (const video of [entranceVideo, hallVideo, turnVideo, lighting]) {
    if (video.hasAttribute('src')) {
      video.removeAttribute('src');
      video.load();
    }
  }
  setPhase('stills');
  moveTo(index);
  schedule();
}
function update(now) {
  tick = 0;
  if (calendar.open || (phase !== 'scrubbing' && phase !== 'stills')) return;
  const target = scrollIndex();
  if (stillMode) { void showStill(target); return; }
  if (seeking !== null) return;
  if (target >= 400 && presented >= 400 && !turnVideo.hasAttribute('src')) loadTurn();
  if (target < courtyard - 12) turnRequested = false;
  const elapsed = Math.min(32, now - (lastSeekUpdate || now - 16));
  lastSeekUpdate = now;
  const delta = (target - easedFrame) * (1 - Math.exp(-elapsed / 52));
  // Bound each decoded jump even when a flick moves the scroll position a long way.
  const maxStep = delta < 0 ? 3 : target <= courtyard && presented <= courtyard ? 7 : 12;
  easedFrame += Math.max(-maxStep, Math.min(maxStep, delta));
  if (Math.abs(target - easedFrame) < 1) easedFrame = target;
  const index = Math.round(easedFrame);
  if (easedFrame !== target) schedule();
  if (presented === index) return;
  scrub = index <= courtyard ? entranceVideo : hallVideo;
  const time = (index - (scrub === hallVideo ? hallOffset : 0) + .5) / fps;
  if (indexedPlayback && scrub.dataset.mobile) {
    seekIndexed(index, Math.sign(target - presented));
    return;
  }
  if (!scrub.hasAttribute('src')) {
    scrub.preload = 'auto';
    setVideoSource(scrub);
  }
  if (scrub.readyState < 1) return;
  if (Math.abs(scrub.currentTime - time) < .5 / fps && paint(index)) {
    clearWatch();
    return;
  }
  seeking = index;
  guard(useStills, 25000);
  clearTimeout(loadingMessage);
  loadingMessage = setTimeout(() => {
    feedback.textContent = 'Buffering video…';
    feedback.hidden = false;
  }, 650);
  scrub.currentTime = time;
}
function indexedSource(video) {
  return new URL(video.dataset.mobile, document.baseURI).href;
}
function seekIndexed(index, direction) {
  const video = scrub;
  const localIndex = index - (video === hallVideo ? hallOffset : 0);
  seeking = index;
  guard(() => {
    indexedPlayback = false;
    seeking = null;
    easedFrame = Math.max(0, presented);
    phoneFrames.clear();
    schedule();
  }, 8000);
  phoneFrames.get(indexedSource(video), localIndex, direction).then(decoded => {
    if (phase !== 'scrubbing' || seeking !== index || scrub !== video || !decoded) return;
    completeSeek(decoded);
  }).catch(() => {
    if (phase !== 'scrubbing' || seeking !== index || scrub !== video) return;
    indexedPlayback = false;
    seeking = null;
    easedFrame = Math.max(0, presented);
    clearWatch();
    phoneFrames.clear();
    schedule();
  });
}
function schedule() { if (!tick) tick = requestAnimationFrame(update); }
function openJourney() {
  if (phase !== 'lighting') return;
  // Keep the lit frame on screen until there is enough media to start scrolling.
  const buffered = scrub.buffered;
  if (!indexedPlayback && (scrub.readyState < 2 || !buffered.length ||
      buffered.start(0) > 0.01 || buffered.end(0) < 2)) {
    if (!waitingForJourney) {
      waitingForJourney = true;
      guard(useStills, 25000);
      feedback.textContent = 'Preparing the entrance…';
      feedback.hidden = false;
    }
    return;
  }
  clearWatch();
  setPhase('scrubbing');
  moveTo(0);
  guard(useStills);
  schedule();
}
lantern.addEventListener('click', () => {
  if (phase !== 'welcome') return;
  lantern.hidden = true;
  palaceSound.start();
  setPhase('lighting');
  context = frame.getContext('2d', {alpha:false});
  if (reducedMotion.matches || !context || lighting.error) { useStills(); return; }
  setVideoSource(lighting);
  guard(useStills);
  playLighting();
});
lighting.addEventListener('playing', () => {
  if (phase !== 'lighting') return;
  if (indexedPlayback) {
    phoneFrames.get(indexedSource(entranceVideo), 0, 1).catch(() => {});
  } else if (!entranceVideo.hasAttribute('src')) {
    entranceVideo.preload = 'auto';
    setVideoSource(entranceVideo);
  }
  clearWatch();
  opening.hidden = true;
  lighting.classList.add('is-playing');
});
lighting.addEventListener('waiting', () => { if (phase === 'lighting') guard(useStills); });
const lightCues = [[.15, 'light'], [.95, 'light'], [1.85, 'light'], [3.5, 'light']];
lighting.addEventListener('timeupdate', () => {
  palaceSound.cross(lastLightTime, lighting.currentTime, lightCues);
  lastLightTime = lighting.currentTime;
});
lighting.addEventListener('ended', openJourney);
function loadHall() {
  if (indexedPlayback) return;
  hallVideo.preload = 'auto';
  setVideoSource(hallVideo);
}
function playLighting() {
  const source = lighting.src;
  lighting.play().catch(() => {
    if (phase === 'lighting' && source === lighting.src && !lighting.error) useStills();
  });
}
lighting.addEventListener('error', () => {
  if (phase !== 'lighting') return;
  if (tryAlternateVideo(lighting)) playLighting();
  else useStills();
});
for (const video of [entranceVideo, hallVideo]) {
  video.addEventListener('error', () => {
    if (tryAlternateVideo(video)) {
      seeking = null;
      if (phase === 'lighting') guard(useStills);
      schedule();
      return;
    }
    if (video === scrub) useStills();
  });
  video.addEventListener('progress', () => { if (video === entranceVideo && lighting.ended) openJourney(); });
  for (const event of ['loadeddata', 'canplay', 'seeked']) {
    video.addEventListener(event, () => {
      if (video !== scrub) return;
      if (video === entranceVideo && lighting.ended) openJourney();
      completeSeek();
      schedule();
    });
  }
}
function completeSeek(decoded) {
  if (phase !== 'scrubbing' || seeking === null) return;
  if (!decoded && (scrub.seeking || scrub.readyState < 2 ||
      indexedPlayback)) return;
  const target = scrollIndex();
  const outsidePath = presented >= 0 &&
    (seeking < Math.min(target, presented) || seeking > Math.max(target, presented));
  if (outsidePath) easedFrame = presented;
  else paint(seeking, decoded);
  clearWatch();
  seeking = null;
  if (presented === courtyard && turnRequested) enterHall();
  schedule();
}
function finishTurn() {
  if (phase !== 'turning') return;
  clearWatch();
  scrub.pause();
  if (!stillMode) {
    paint(stairs);
    scrub = hallVideo;
    if (!hallVideo.hasAttribute('src')) loadHall();
  }
  unlocked = true;
  invitation.classList.add('hall-unlocked');
  setPhase(stillMode ? 'stills' : 'scrubbing');
  moveTo(stairs);
  announcement.textContent = 'Scroll to explore the Nikaah hall and balcony.';
  schedule();
}
document.addEventListener('visibilitychange', () => {
  if (phase !== 'turning') return;
  if (document.hidden) {
    scrub.pause();
    clearWatch();
  } else {
    guard(retryTurn);
    playTurn();
  }
});
function enterHall() {
  if (turn.hidden || unlocked || (phase !== 'scrubbing' && phase !== 'stills')) return;
  turnRequested = false;
  seeking = null;
  phoneFrames.clear();
  turnAttempt++;
  setPhase('turning');
  turn.hidden = true;
  if (stillMode) { finishTurn(); return; }
  skipTurn.hidden = true;
  scrub = turnVideo;
  if (!turnVideo.hasAttribute('src') || turnVideo.error) loadTurn();
  if (turnVideo.currentTime > 0) turnVideo.currentTime = 0;
  guard(retryTurn, 12000);
  playTurn();
}
function loadTurn() {
  turnVideo.preload = 'auto';
  turnVideo.src = turnVideo.dataset.src;
}
function retryTurn() {
  if (phase !== 'turning') return;
  turnAttempt++;
  turnStarting = false;
  clearWatch();
  turnVideo.pause();
  turnVideo.classList.remove('gliding');
  scrub = entranceVideo;
  setPhase('scrubbing');
  turn.hidden = false;
  skipTurn.hidden = false;
}
turnVideo.addEventListener('error', retryTurn);
turnVideo.addEventListener('ended', finishTurn);
turnVideo.addEventListener('waiting', () => {
  if (phase === 'turning' && !document.hidden) guard(retryTurn, 12000);
});
turnVideo.addEventListener('playing', () => {
  if (phase !== 'turning') return;
  clearWatch();
  turnVideo.classList.add('gliding');
  if (!hallVideo.hasAttribute('src')) loadHall();
});
skipTurn.addEventListener('click', () => {
  unlocked = true;
  invitation.classList.add('hall-unlocked');
  useStills();
  moveTo(bookStill);
  skipTurn.hidden = true;
});
function playTurn() {
  if (turnStarting || !scrub.paused) return;
  turnStarting = true;
  const attempt = turnAttempt;
  scrub.play().catch(() => {
    if (attempt === turnAttempt && phase === 'turning' && !document.hidden) retryTurn();
  }).finally(() => { if (attempt === turnAttempt) turnStarting = false; });
}
scene.addEventListener('pointerdown', e => {
  if (!unlocked && (phase === 'scrubbing' || phase === 'stills') &&
      (!turn.hidden || scrollIndex() >= courtyard - 12) && e.isPrimary && e.button === 0) {
    swipe = { id:e.pointerId, x:e.clientX, y:e.clientY };
  }
});
function tryTouchSwipe(e) {
  if (e.pointerId !== swipe?.id) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (Math.abs(dx) >= 26 && Math.abs(dx) > Math.abs(dy) * 1.15) {
    swipe = null;
    if (turn.hidden) turnRequested = true;
    else enterHall();
  }
}
scene.addEventListener('pointermove', tryTouchSwipe);
scene.addEventListener('pointerup', e => {
  tryTouchSwipe(e);
  swipe = null;
});
scene.addEventListener('lostpointercapture', () => { swipe = null; });
scene.addEventListener('pointercancel', () => { swipe = null; });
scene.addEventListener('wheel', e => {
  if (turn.hidden || e.ctrlKey || e.deltaMode !== 0 || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.6) return;
  e.preventDefault();
  if (e.timeStamp - lastWheel > 180) wheelTravel = 0;
  lastWheel = e.timeStamp;
  wheelTravel = e.deltaX < 0 ? wheelTravel - e.deltaX : 0;
  if (wheelTravel >= 65) enterHall();
}, {passive:false});
turn.addEventListener('click', enterHall);
window.addEventListener('keydown', e => {
  if (e.key === 'ArrowRight' && !turn.hidden && !calendar.open) { e.preventDefault(); enterHall(); }
});
let calendarPosition = 0;
pages[0].addEventListener('click', () => {
  calendarPosition = invitation.scrollTop;
  calendar.showModal();
  for (const type of ['wheel', 'touchmove']) {
    window.addEventListener(type, keepCalendarInView, {passive:false});
  }
});
function keepCalendarInView(event) {
  if (calendar.scrollHeight <= calendar.clientHeight) event.preventDefault();
}
calendar.addEventListener('close', () => {
  for (const type of ['wheel', 'touchmove']) window.removeEventListener(type, keepCalendarInView);
  schedule();
});
invitation.addEventListener('scroll', () => {
  if (calendar.open && invitation.scrollTop !== calendarPosition) invitation.scrollTop = calendarPosition;
  else schedule();
}, {passive:true});
window.addEventListener('resize', () => {
  schedule();
});
window.visualViewport?.addEventListener('resize', schedule);
reducedMotion.addEventListener('change', e => {
  if (!e.matches) return;
  if (phase === 'turning') finishTurn();
  useStills();
});
