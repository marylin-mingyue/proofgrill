import { t } from './i18n.js';
import availableMusic from '/available-music.js';
import { playlists } from './study-music-tracks.js';

const music = {
  spring: { zh: '春 · 轻摇摆', en: 'Spring · Light swing', tracks: playlists.spring },
  summer: { zh: '夏 · 波萨诺瓦', en: 'Summer · Bossa nova', tracks: playlists.summer },
  autumn: { zh: '秋 · 慢爵士', en: 'Autumn · Slow jazz', tracks: playlists.autumn },
  winter: { zh: '冬 · 圣诞爵士', en: 'Winter · Christmas jazz', tracks: playlists.winter },
  white: { zh: '白噪音', en: 'White noise', tracks: [] }
};
const available = new Set(availableMusic);
for (const [id, option] of Object.entries(music)) {
  if (id === 'white') continue;
  option.tracks = option.tracks.filter(track => available.has(track.id));
  if (!option.tracks.length) delete music[id];
}

function whiteNoise(context) {
  const buffer = context.createBuffer(1, 3 * context.sampleRate, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < samples.length; index++) samples[index] = 2 * Math.random() - 1;
  return buffer;
}

export function installStudyMusic() {
  const triggers = [...document.querySelectorAll('[data-study-music]')];
  const panel = document.createElement('dialog');
  panel.className = 'study-dialog music-dialog';
  panel.setAttribute('aria-labelledby', 'study-music-title');
  panel.innerHTML =
    '<header><h2 id="study-music-title"></h2><form method="dialog"><button class="close-card">×</button></form></header>' +
    '<label class="study-field"><span id="music-track-label"></span><select id="music-track"></select></label>' +
    '<div class="music-credit" id="music-credit" hidden><label class="study-field"><span id="music-song-label"></span><select id="music-song"></select></label>' +
    '<div><a id="music-source" target="_blank" rel="noopener noreferrer"></a>' +
    '<span aria-hidden="true"> · </span><a id="music-license" target="_blank" rel="noopener noreferrer"></a></div></div>' +
    '<label class="study-field"><span id="music-volume-label"></span><input id="music-volume" type="range" min="0" max="1" step=".01"></label>' +
    '<div class="music-actions"><button type="button" class="button" id="music-play"></button>' +
    '<button type="button" class="button" id="music-next" hidden></button></div><p id="music-status" role="status" hidden></p>' +
    '<audio id="music-player" preload="none" hidden></audio>';
  document.body.append(panel);
  const find = id => panel.querySelector('#' + id);
  const selector = find('music-track');
  const volume = find('music-volume');
  const playButton = find('music-play');
  const next = find('music-next');
  const songPicker = find('music-song');
  const player = find('music-player');
  let choice = Object.hasOwn(music, 'spring') ? 'spring' : 'white';
  let loudness = .34;
  try {
    const preference = JSON.parse(localStorage.getItem('tcs-study-music'));
    if (Object.hasOwn(music, preference?.choice)) choice = preference.choice;
    if (Number.isFinite(preference?.loudness)) loudness = Math.max(0, Math.min(1, preference.loudness));
  } catch {}
  volume.value = loudness;
  let index = 0;
  let context;
  let output;
  let noiseBuffer;
  let noise;
  let requested = false;
  let pending = false;
  let failed = false;
  let version = 0;

  function paint() {
    find('study-music-title').textContent = t('背景音乐');
    panel.querySelector('.close-card').setAttribute('aria-label', t('关闭', 'Close'));
    find('music-track-label').textContent = t('声音', 'Sound');
    find('music-volume-label').textContent = t('音量', 'Volume');
    find('music-song-label').textContent = t('曲目', 'Track');
    selector.replaceChildren(...Object.entries(music).map(([id, option]) => new Option(t(option.zh, option.en), id)));
    selector.value = choice;
    playButton.textContent = requested ? t('暂停', 'Pause') : t('播放', 'Play');
    const tracks = music[choice].tracks;
    next.hidden = tracks.length < 2;
    next.textContent = t('下一首', 'Next track');
    const song = tracks[index];
    find('music-credit').hidden = !song;
    if (song) {
      songPicker.replaceChildren(...tracks.map((track, position) => new Option(
        String(position + 1).padStart(2, '0') + ' · ' + track.title, String(position))));
      songPicker.value = String(index);
      const source = find('music-source');
      source.href = song.source;
      source.textContent = song.artist;
      const license = find('music-license');
      license.href = song.license;
      license.textContent = song.license.endsWith('/by-sa/3.0/') ? 'CC BY-SA 3.0' : 'CC BY 4.0';
    }
    find('music-status').hidden = !pending && !failed;
    find('music-status').textContent = failed ? t('无法播放背景声音。', 'Could not play background audio.') : t('正在准备…', 'Preparing audio…');
    for (const trigger of triggers) trigger.dataset.playing = String(requested && !pending);
  }

  function save() {
    try { localStorage.setItem('tcs-study-music', JSON.stringify({ choice, loudness })); } catch {}
  }

  function stopPlayback() {
    ++version;
    player.pause();
    if (noise) {
      noise.stop();
      noise.disconnect();
      noise = null;
    }
  }

  function updateVolume() {
    output?.gain.setTargetAtTime(loudness ** 1.4 * (choice === 'white' ? .047 : .19), context.currentTime, .025);
  }

  async function play() {
    stopPlayback();
    const ticket = version;
    requested = pending = true;
    failed = false;
    paint();
    try {
      if (!context) {
        const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        const device = new Audio();
        const level = device.createGain();
        level.gain.value = 0;
        level.connect(device.destination);
        device.createMediaElementSource(player).connect(level);
        output = level;
        context = device;
      }
      updateVolume();
      const resumed = context.resume();
      const song = music[choice].tracks[index];
      if (song) {
        const path = '/music/' + song.id + '.m4a';
        if (player.getAttribute('src') !== path) player.src = path;
        player.loop = music[choice].tracks.length === 1;
        await Promise.all([resumed, player.play()]);
      } else {
        await resumed;
        if (ticket !== version) return;
        noiseBuffer ??= whiteNoise(context);
        noise = context.createBufferSource();
        noise.buffer = noiseBuffer;
        noise.loop = true;
        noise.connect(output);
        noise.start();
      }
    } catch {
      if (ticket !== version) return;
      stopPlayback();
      requested = pending = false;
      failed = true;
      paint();
      return;
    } finally {
      if (ticket === version) {
        pending = false;
        paint();
      }
    }
  }

  function advance() {
    const tracks = music[choice].tracks;
    if (tracks.length < 2) return;
    index = (index + 1) % tracks.length;
    if (requested) void play();
    else paint();
  }

  playButton.addEventListener('click', () => {
    if (!requested) void play();
    else {
      stopPlayback();
      requested = pending = false;
      paint();
    }
  });
  next.addEventListener('click', advance);
  songPicker.addEventListener('change', () => {
    index = Number(songPicker.value);
    if (requested) void play();
    else paint();
  });
  player.addEventListener('ended', () => { if (requested) advance(); });
  player.addEventListener('error', () => {
    if (!player.error || !requested || pending || choice === 'white') return;
    stopPlayback();
    requested = false;
    failed = true;
    paint();
  });
  selector.addEventListener('change', () => {
    const selected = selector.value;
    if (choice === selected) return;
    player.removeAttribute('src');
    player.load();
    choice = selected;
    index = 0;
    failed = false;
    save();
    if (requested) void play();
    else paint();
  });
  volume.addEventListener('input', () => {
    loudness = Number(volume.value);
    updateVolume();
    save();
  });
  for (const trigger of triggers) trigger.addEventListener('click', () => {
    paint();
    panel.showModal();
  });
  window.addEventListener('study-language', paint);
  window.addEventListener('pagehide', () => {
    stopPlayback();
    requested = pending = false;
    paint();
  });
  paint();
}
