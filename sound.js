'use strict';

// Cue positions are in seconds on the displayed film, independent of scroll speed.
const palaceSound = (() => {
  const music = new Audio('assets/palace-music.m4a');
  music.preload = 'none';
  music.loop = true;
  music.volume = .45;
  const toggle = document.querySelector('#sound-toggle');
  const cues = [[12.6, 'latch'], [13.1, 'door'], [14.5, 'door'],
    [44.65, 'page'], [50.75, 'curtain'], [51.3, 'curtain']];
  let audio;
  let enabled = false;
  let manuallySet = false;
  const buffers = new Map();
  const active = new Set();

  function setEnabled(value) {
    enabled = value;
    toggle.setAttribute('aria-pressed', String(value));
    toggle.textContent = value ? 'Mute sound' : 'Play sound';
    syncVisibility();
  }

  function syncVisibility() {
    if (!enabled || document.hidden) {
      music.pause();
      for (const source of active) source.stop();
      active.clear();
      return;
    }
    music.play().catch(() => {});
    const AudioEngine = window.AudioContext || window.webkitAudioContext;
    if (AudioEngine) {
      audio ??= new AudioEngine();
      audio.resume().catch(() => {});
    }
  }

  function effect(kind, backwards) {
    if (!enabled || document.hidden || audio?.state !== 'running') return;
    const key = kind + backwards;
    if (!buffers.has(key)) {
      const duration = { light: .65, latch: .28, door: 1.05, page: .65, curtain: .9 }[kind];
      const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * duration), audio.sampleRate);
      const samples = buffer.getChannelData(0);
      let low = 0;
      let slow = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / audio.sampleRate;
        const progress = t / duration;
        const noise = Math.random() * 2 - 1;
        low += .21 * (noise - low);
        slow += .025 * (noise - slow);
        const envelope = Math.sin(Math.PI * progress) ** 1.6;
        let value;
        if (kind === 'light') value = .11 * Math.sin(2 * Math.PI * 920 * t) * Math.exp(-7 * t) + .22 * low;
        else if (kind === 'latch') value = .9 * (low - slow) * Math.exp(-18 * t);
        else if (kind === 'door') value = .2 * Math.sin(2 * Math.PI * (68 * t + 52 * t * t)) * (.5 + .5 * Math.sin(40 * t)) + .65 * slow;
        else if (kind === 'page') value = .63 * (low - slow) * (.7 + .3 * Math.sin(47 * t));
        else value = .86 * (low - slow) + .3 * slow;
        samples[backwards ? samples.length - i - 1 : i] = value * envelope * .36;
      }
      buffers.set(key, buffer);
    }
    const source = audio.createBufferSource();
    source.buffer = buffers.get(key);
    source.connect(audio.destination);
    active.add(source);
    source.onended = () => { active.delete(source); source.disconnect(); };
    source.start();
  }

  function cross(previous, next, timeline = cues) {
    if (previous < 0 || previous === next) return;
    const reverse = next < previous;
    const crossed = timeline.filter(([time]) =>
      reverse ? next <= time && time < previous : previous < time && time <= next);
    const cue = reverse ? crossed[0] : crossed.at(-1);
    if (cue && Math.abs(next - cue[0]) < 1.25) effect(cue[1], reverse);
  }

  document.addEventListener('visibilitychange', syncVisibility);
  toggle.addEventListener('click', () => {
    manuallySet = true;
    setEnabled(!enabled);
  });
  return { start: () => { if (!manuallySet) setEnabled(true); }, cross };
})();
