'use strict';

const STORAGE_KEY = 'back-track:v1';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const els = {
  setupScreen: $('#setupScreen'),
  playScreen: $('#playScreen'),
  winScreen: $('#winScreen'),
  resumeBtn: $('#resumeBtn'),
  playerList: $('#playerList'),
  addPlayerForm: $('#addPlayerForm'),
  newPlayer: $('#newPlayer'),
  modeHelp: $('#modeHelp'),
  lengthLabel: $('#lengthLabel'),
  lengthGroup: $('#lengthGroup'),
  fromYear: $('#fromYear'),
  toYear: $('#toYear'),
  songCount: $('#songCount'),
  startBtn: $('#startBtn'),
  howBtn: $('#howBtn'),
  howDialog: $('#howDialog'),
  quitBtn: $('#quitBtn'),
  confirmDialog: $('#confirmDialog'),
  roundLabel: $('#roundLabel'),
  scoreboard: $('#scoreboard'),
  turnLabel: $('#turnLabel'),
  songCard: $('#songCard'),
  record: $('#record'),
  art: $('#art'),
  songYear: $('#songYear'),
  songTitle: $('#songTitle'),
  songArtist: $('#songArtist'),
  playBtn: $('#playBtn'),
  progressBar: $('#progressBar'),
  playerNote: $('#playerNote'),
  timelinePanel: $('#timelinePanel'),
  timelineTitle: $('#timelineTitle'),
  timeline: $('#timeline'),
  missedPanel: $('#missedPanel'),
  missedTitle: $('#missedTitle'),
  missedList: $('#missedList'),
  guessPanel: $('#guessPanel'),
  guessList: $('#guessList'),
  resultLabel: $('#resultLabel'),
  lockBtn: $('#lockBtn'),
  nextBtn: $('#nextBtn'),
  winnerName: $('#winnerName'),
  winnerNote: $('#winnerNote'),
  standings: $('#standings'),
  againBtn: $('#againBtn'),
  newGameBtn: $('#newGameBtn'),
  audio: $('#audio'),
};

// ---- Songs ----
// SONGS (from songs.js) is a list of [year, title, artist, appleTrackId].

const song = (i) => {
  const [year, title, artist, id] = SONGS[i];
  return { year, title, artist, id };
};
const FIRST_DECADE = Math.floor(Math.min(...SONGS.map((s) => s[0])) / 10) * 10;
const LAST_YEAR = Math.max(...SONGS.map((s) => s[0]));
const LAST_DECADE = Math.floor(LAST_YEAR / 10) * 10;

const LENGTHS = { timeline: [5, 8, 10], year: [5, 10, 15] };

const MODE_HELP = {
  timeline: 'Take turns placing each song in your own timeline. Place it right to keep the card.',
  year: 'Everyone guesses the year of every song. Closest guesses score the most.',
};
// ---- State ----
// settings: { players: [name], mode: 'timeline' | 'year', length: { timeline, year }, from, to }
// game (while playing): {
//   mode, target, players: [{ name, cards: [songIndex], score, missed,
//     wrong: [songIndex], scored: [songIndex], guessed: { songIndex: year } }],
//     (scored and guessed are for Guess the year)
//   deck: [songIndex], turn, round, current: songIndex, minYear, maxYear,
//   phase: 'guess' | 'reveal', slot, guesses: [year | null], result, over,
//   lastRound: { left: turns still to play, by: player who reached the target } }

function loadState() {
  const fresh = {
    settings: { players: [], mode: 'timeline', length: { timeline: 8, year: 10 }, from: FIRST_DECADE, to: LAST_DECADE },
    game: null,
  };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && saved.settings) return { ...fresh, ...saved, settings: { ...fresh.settings, ...saved.settings } };
  } catch { /* fall through to a fresh state */ }
  return fresh;
}

let state = loadState();

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch { /* storage full or unavailable; keep running in memory */ }
}

const shuffle = (list) => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};

function songsInRange() {
  const { from, to } = state.settings;
  return SONGS.map((_, i) => i).filter((i) => SONGS[i][0] >= from && SONGS[i][0] <= to + 9);
}

// ---- Music ----
// Each song's preview clip, artwork and Apple Music link come from the iTunes
// lookup API, fetched once and remembered for the session.

const media = new Map();
// The same results once they've arrived, so a tap can use them without waiting.
const ready = new Map();

const LOOKUP = 'https://itunes.apple.com/lookup?country=US&entity=song&id=';
const artUrl = (hit) => (hit.artworkUrl100 ? hit.artworkUrl100.replace('100x100', '300x300') : '');

function getMedia(i) {
  if (!media.has(i)) {
    const request = fetch(LOOKUP + song(i).id)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        const hit = data.results.find((r) => r.kind === 'song') || {};
        const m = {
          preview: hit.previewUrl || '',
          art: artUrl(hit),
        };
        ready.set(i, m);
        setCover(i, m.art);
        return m;
      });
    request.catch(() => media.delete(i)); // let a later attempt retry
    media.set(i, request);
  }
  return media.get(i);
}

// Cover art for the timeline cards: song index -> image URL ('' if there is none).
const covers = new Map();
const coversLoading = new Set();

function setCover(i, url) {
  covers.set(i, url);
  for (const el of $$(`.cover[data-song="${i}"]`)) showCover(el, url);
}

function showCover(el, url) {
  if (url) el.style.backgroundImage = `url("${url}")`;
}

// Fetch any covers we don't have yet in a single request, since Apple limits
// how often the lookup can be called.
function loadCovers(songs) {
  const missing = songs.filter((i) => !covers.has(i) && !coversLoading.has(i));
  if (!missing.length) return;
  missing.forEach((i) => coversLoading.add(i));
  fetch(LOOKUP + missing.map((i) => song(i).id).join(','))
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((data) => {
      const byId = new Map(data.results.map((r) => [r.trackId, r]));
      for (const i of missing) {
        const hit = byId.get(song(i).id) || {};
        // The clip comes with it, so the song can start straight from a tap later.
        if (hit.previewUrl && !ready.has(i)) ready.set(i, { preview: hit.previewUrl, art: artUrl(hit) });
        setCover(i, artUrl(hit));
      }
    })
    .catch(() => { /* the card keeps its plain square; try again next time it's drawn */ })
    .finally(() => missing.forEach((i) => coversLoading.delete(i)));
}

// A tenth of a second of silence, as a WAV file.
const SILENCE = (() => {
  const samples = 800;
  const view = new DataView(new ArrayBuffer(44 + samples * 2));
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true); view.setUint32(28, 16000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples * 2, true);
  return URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
})();

// iOS only lets audio start directly from a tap. Starting a silent clip
// during the tap unlocks the player, so the song can start once it loads.
function unlockAudio() {
  els.audio.src = SILENCE;
  els.audio.play().catch(() => {});
}

function stopAudio() {
  els.audio.pause();
  els.audio.removeAttribute('src');
  els.audio.load();
  els.playBtn.classList.remove('playing', 'loading');
  els.record.classList.remove('playing');
  els.progressBar.style.width = '0';
}

// How many songs in a row may be skipped before we assume the connection is
// down, rather than working through the whole deck.
const MAX_SKIPS = 5;
let skips = 0;

// When a song's clip can't be played, quietly swap in another song. Only
// while guessing: once revealed, the song has already been scored.
function skipSong() {
  const game = state.game;
  if (game.phase === 'guess' && game.deck.length && skips < MAX_SKIPS) {
    skips++;
    game.current = game.deck.pop();
    save();
    loadCurrentSong();
    return;
  }
  autoplay = false;
  els.playBtn.classList.remove('loading');
  els.playerNote.textContent = 'Couldn\'t load a song. Check your connection and tap play to try again.';
}

// True from tapping Next turn until the new song starts, so it plays without
// another tap.
let autoplay = false;

function startPlayback() {
  els.audio.play().catch(() => {
    els.playerNote.textContent = 'Tap play to start the music.';
  });
  autoplay = false;
}

// Load the current song so the play button can start it straight away (iOS
// only allows audio to start directly from a tap).
function loadCurrentSong() {
  const game = state.game;
  const i = game.current;
  stopAudio();
  els.playerNote.textContent = '';

  const use = (m) => {
    els.playBtn.classList.remove('loading');
    els.audio.src = m.preview;
    if (autoplay) startPlayback();
    if (game.phase === 'reveal' && m.art) showArt(m.art);
  };

  // Usually the clip was fetched ahead of time: use it right away, while
  // we're still inside the tap that got us here.
  const known = ready.get(i);
  if (known && known.preview) {
    use(known);
    if (game.deck.length) getMedia(game.deck[game.deck.length - 1]).catch(() => {});
    return;
  }

  els.playBtn.classList.add('loading');
  getMedia(i).then((m) => {
    if (state.game !== game || game.current !== i) return;
    if (!m.preview) { skipSong(); return; }
    use(m);
  }).catch(() => {
    if (state.game !== game || game.current !== i) return;
    skipSong();
  });

  // Fetch the next song too so it's ready when the turn changes.
  if (game.deck.length) getMedia(game.deck[game.deck.length - 1]).catch(() => {});
}

function showArt(src) {
  els.art.src = src;
  els.art.hidden = false;
}

els.playBtn.addEventListener('click', () => {
  const audio = els.audio;
  if (!audio.getAttribute('src')) { skips = 0; loadCurrentSong(); return; }
  if (audio.paused) audio.play().catch(() => { els.playerNote.textContent = 'Tap play again to start the music.'; });
  else audio.pause();
});

els.audio.addEventListener('play', () => {
  if (els.audio.getAttribute('src') === SILENCE) return;
  // Keep the lock screen and Control Center from giving the song away.
  if ('mediaSession' in navigator && window.MediaMetadata) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: 'Mystery song', artist: 'Back Track' });
  }
  els.playBtn.classList.add('playing');
  els.record.classList.add('playing');
  els.playerNote.textContent = '';
});
// The clip loaded fine, so the connection is working.
els.audio.addEventListener('loadedmetadata', () => { skips = 0; });
// The clip itself is broken or missing.
els.audio.addEventListener('error', () => {
  const src = els.audio.getAttribute('src');
  if (src && src !== SILENCE) skipSong();
});
els.audio.addEventListener('pause', () => {
  els.playBtn.classList.remove('playing');
  els.record.classList.remove('playing');
});
els.audio.addEventListener('timeupdate', () => {
  const { currentTime, duration } = els.audio;
  els.progressBar.style.width = duration ? `${(currentTime / duration) * 100}%` : '0';
});

// ---- Replaying songs on the winner screen ----
// This has its own player, so it never touches the game's play button.

const replay = new Audio();
let replayCard = null; // the card whose song is playing or loading

function markPlaying(card, playing) {
  const cover = card.querySelector('.cover');
  card.classList.toggle('playing', playing);
  cover.setAttribute('aria-label', `${playing ? 'Stop' : 'Play'} ${song(+cover.dataset.song).title}`);
}

function stopReplay() {
  if (!replayCard) return;
  markPlaying(replayCard, false);
  replayCard = null;
  replay.pause();
}

function replayFailed(card) {
  if (replayCard !== card) return;
  stopReplay();
  card.querySelector('.a').textContent = 'Couldn\'t play this song. Tap to try again.';
}

// Play a card's song, stopping any other. Tapping the one that's playing stops it.
function toggleReplay(card, i) {
  const wasPlaying = replayCard === card;
  stopReplay();
  if (wasPlaying) return;
  replayCard = card;
  markPlaying(card, true);

  const start = (m) => {
    if (replayCard !== card) return; // stopped or switched while loading
    if (!m.preview) { replayFailed(card); return; }
    if ('mediaSession' in navigator && window.MediaMetadata) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: song(i).title, artist: song(i).artist });
    }
    replay.src = m.preview;
    replay.play().catch((e) => { if (e.name !== 'AbortError') replayFailed(card); });
  };
  const known = ready.get(i);
  if (known && known.preview) { start(known); return; }
  // Not fetched yet: unlock the player during this tap, as unlockAudio does.
  replay.src = SILENCE;
  replay.play().catch(() => {});
  getMedia(i).then(start).catch(() => replayFailed(card));
}

const replayingSong = () => replayCard && replay.getAttribute('src') !== SILENCE;
replay.addEventListener('ended', () => { if (replayingSong()) stopReplay(); });
// Paused from the lock screen or headphones
replay.addEventListener('pause', () => { if (replayingSong() && replay.paused) stopReplay(); });
replay.addEventListener('error', () => { if (replayingSong()) replayFailed(replayCard); });

// ---- Setup screen ----

function show(screen) {
  stopReplay();
  for (const s of [els.setupScreen, els.playScreen, els.winScreen]) s.hidden = s !== screen;
  window.scrollTo(0, 0);
}

function renderSetup() {
  const { settings } = state;

  els.playerList.replaceChildren(...settings.players.map((name, i) => {
    const li = document.createElement('li');
    li.textContent = name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '✕';
    remove.setAttribute('aria-label', `Remove ${name}`);
    remove.addEventListener('click', () => {
      settings.players.splice(i, 1);
      save();
      renderSetup();
    });
    li.append(remove);
    return li;
  }));

  for (const b of $$('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === settings.mode));
  els.modeHelp.textContent = MODE_HELP[settings.mode];
  els.lengthLabel.textContent = settings.mode === 'timeline' ? 'Cards to win' : 'Rounds';
  els.lengthGroup.replaceChildren(...LENGTHS[settings.mode].map((n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = n;
    b.setAttribute('aria-pressed', String(settings.length[settings.mode] === n));
    b.addEventListener('click', () => {
      settings.length[settings.mode] = n;
      save();
      renderSetup();
    });
    return b;
  }));

  const decades = [];
  for (let d = FIRST_DECADE; d <= LAST_DECADE; d += 10) decades.push(d);
  const options = (selected) => decades.map((d) => new Option(`${d}s`, d, false, d === selected));
  els.fromYear.replaceChildren(...options(settings.from));
  els.toYear.replaceChildren(...options(settings.to));

  const count = songsInRange().length;
  const needed = neededSongs();
  els.songCount.textContent = `${count} songs from ${settings.from} to ${Math.min(settings.to + 9, LAST_YEAR)}.`
    + (count < needed ? ` That's not enough for this game; widen the years.` : '');
  els.startBtn.disabled = settings.players.length === 0 || count < needed;

  els.resumeBtn.hidden = !(state.game && !state.game.over);
}

function neededSongs() {
  const { settings } = state;
  const players = Math.max(1, settings.players.length);
  return settings.mode === 'timeline' ? players * 2 : settings.length.year;
}

els.addPlayerForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = els.newPlayer.value.trim();
  if (!name) return;
  state.settings.players.push(name);
  els.newPlayer.value = '';
  save();
  renderSetup();
});

for (const b of $$('[data-mode]')) {
  b.addEventListener('click', () => {
    state.settings.mode = b.dataset.mode;
    save();
    renderSetup();
  });
}

els.fromYear.addEventListener('change', () => {
  state.settings.from = +els.fromYear.value;
  if (state.settings.to < state.settings.from) state.settings.to = state.settings.from;
  save();
  renderSetup();
});
els.toYear.addEventListener('change', () => {
  state.settings.to = +els.toYear.value;
  if (state.settings.from > state.settings.to) state.settings.from = state.settings.to;
  save();
  renderSetup();
});

els.howBtn.addEventListener('click', () => els.howDialog.showModal());
els.startBtn.addEventListener('click', startGame);
els.resumeBtn.addEventListener('click', () => {
  show(els.playScreen);
  renderPlay();
  loadCurrentSong();
});

// ---- Game ----

function startGame() {
  const { settings } = state;
  const deck = shuffle(songsInRange());
  const game = {
    mode: settings.mode,
    target: settings.length[settings.mode],
    // In the timeline game everyone starts with one card already face up.
    players: settings.players.map((name) => ({ name, cards: settings.mode === 'timeline' ? [deck.pop()] : [], score: 0, missed: 0, wrong: [], scored: [], guessed: {} })),
    deck,
    turn: 0,
    round: 1,
    current: deck.pop(),
    minYear: settings.from,
    maxYear: Math.min(settings.to + 9, LAST_YEAR),
    phase: 'guess',
    slot: null,
    guesses: settings.players.map(() => null),
    result: null,
    over: false,
  };
  state.game = game;
  save();
  show(els.playScreen);
  renderPlay();
  // Start the first song too, the same as Next turn does.
  unlockAudio();
  autoplay = true;
  loadCurrentSong();
}

const byYear = (a, b) => SONGS[a][0] - SONGS[b][0];

function renderPlay() {
  const game = state.game;
  const current = game.players[game.turn];
  const s = song(game.current);
  const revealed = game.phase === 'reveal';

  // The last round starts with the turn after the one that reached the target.
  const lastRound = game.lastRound && game.players.length > 1
    && !(game.turn === game.lastRound.by && game.lastRound.left === game.players.length - 1);
  els.roundLabel.textContent = game.mode === 'year' ? `Round ${game.round} of ${game.target}`
    : lastRound ? 'Last round' : `Round ${game.round}`;

  els.scoreboard.replaceChildren(...game.players.map((p, i) => {
    const li = document.createElement('li');
    if (game.mode === 'timeline' && i === game.turn) li.className = 'current';
    const name = document.createElement('span');
    name.textContent = p.name;
    const pts = document.createElement('span');
    pts.className = 'pts';
    pts.textContent = game.mode === 'timeline' ? `${p.cards.length}/${game.target}` : p.score;
    li.append(name, pts);
    if (p.missed) {
      const missed = document.createElement('span');
      missed.className = 'missed';
      missed.textContent = `✕${p.missed}`;
      missed.setAttribute('aria-label', `${p.missed} missed`);
      li.append(missed);
    }
    return li;
  }));

  els.turnLabel.textContent = game.mode === 'timeline'
    ? (game.players.length > 1 ? `${current.name}'s ${lastRound ? 'last turn' : 'turn'}` : 'Your turn')
    : 'Everyone guess!';

  els.songCard.classList.toggle('revealed', revealed);
  els.songYear.textContent = revealed ? s.year : '?';
  els.songTitle.textContent = revealed ? s.title : 'Mystery song';
  els.songArtist.textContent = revealed ? s.artist : '';
  if (!revealed) els.art.hidden = true;

  els.timelinePanel.hidden = game.mode !== 'timeline';
  els.guessPanel.hidden = game.mode !== 'year';
  if (game.mode === 'timeline') renderTimeline(current, s, revealed);
  else renderGuesses(s, revealed);

  els.resultLabel.hidden = !revealed;
  if (revealed) {
    els.resultLabel.textContent = game.result.text;
    els.resultLabel.className = `result ${game.result.good ? 'good' : 'bad'}`;
  }

  els.lockBtn.hidden = revealed;
  els.lockBtn.disabled = !readyToLock(game);
  els.nextBtn.hidden = !revealed;
  els.nextBtn.textContent = isGameOver() ? 'See the winner' : 'Next turn';
}

function cardItem(i, extraClass, note) {
  const s = song(i);
  const li = document.createElement('li');
  li.className = `tl-card ${extraClass || ''}`;
  const y = document.createElement('span');
  y.className = 'y';
  y.textContent = s.year;
  const cover = document.createElement('span');
  cover.className = 'cover';
  cover.dataset.song = i;
  showCover(cover, covers.get(i));
  const text = document.createElement('div');
  text.style.minWidth = '0';
  const t = document.createElement('div');
  t.className = 't';
  t.textContent = s.title;
  const a = document.createElement('div');
  a.className = 'a';
  a.textContent = note ? `${note} · ${s.artist}` : s.artist;
  text.append(t, a);
  li.append(y, cover, text);
  return li;
}

function renderTimeline(player, s, revealed) {
  const game = state.game;
  const cards = [...player.cards].sort(byYear);
  els.timelineTitle.textContent = revealed
    ? `${player.name}'s timeline`
    : 'Where does this song fit?';
  els.timeline.classList.toggle('locked', revealed);

  const items = [];
  if (revealed) {
    // Show the song where it really belongs: kept if right, faded if wrong.
    const shown = game.result.good ? cards : [...cards, game.current].sort(byYear);
    for (const i of shown) items.push(cardItem(i, i === game.current ? (game.result.good ? 'new' : 'wrong') : ''));
  } else {
    for (let slot = 0; slot <= cards.length; slot++) {
      const before = cards[slot - 1];
      const after = cards[slot];
      // Two cards from the same year leave no gap between them: a song from
      // that year fits just as well before or after the pair.
      const sameYear = before !== undefined && after !== undefined && SONGS[before][0] === SONGS[after][0];
      if (!sameYear) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'slot';
        b.textContent = cards.length === 0 ? 'Place it here'
          : before === undefined ? `Before ${SONGS[after][0]}`
          : after === undefined ? `After ${SONGS[before][0]}`
          : `Between ${SONGS[before][0]} and ${SONGS[after][0]}`;
        b.setAttribute('aria-pressed', String(game.slot === slot));
        b.addEventListener('click', () => {
          game.slot = slot;
          save();
          renderPlay();
        });
        const li = document.createElement('li');
        li.append(b);
        items.push(li);
      }
      if (after !== undefined) items.push(cardItem(after));
    }
  }
  els.timeline.replaceChildren(...items);

  // A song just placed wrongly is already shown in the timeline above, so it
  // joins this list from the next turn. Older saved games have no list.
  const wrong = (player.wrong || []).filter((i) => !(revealed && i === game.current)).sort(byYear);
  els.missedPanel.hidden = !wrong.length;
  els.missedTitle.textContent = `Missed songs (${wrong.length})`;
  els.missedList.replaceChildren(...wrong.map((i) => cardItem(i)));
  loadCovers(game.players.flatMap((p) => [...p.cards, ...(p.wrong || [])]));
}

const points = (guess, year) => {
  const off = Math.abs(guess - year);
  return off === 0 ? 3 : off <= 2 ? 2 : off <= 5 ? 1 : 0;
};

// Timeline: a slot is chosen. Guess the year: everyone has entered a year.
const readyToLock = (game) => (game.mode === 'timeline'
  ? game.slot !== null
  : game.guesses.every((g) => g !== null && g !== undefined));

// Games saved before the year range was stored use the whole song list's range.
const yearRange = (game) => [game.minYear || FIRST_DECADE, game.maxYear || LAST_YEAR];

function renderGuesses(s, revealed) {
  const game = state.game;
  const [minYear, maxYear] = yearRange(game);
  const clamp = (year) => Math.min(maxYear, Math.max(minYear, year));
  const middle = Math.round((minYear + maxYear) / 2);
  els.guessList.replaceChildren(...game.players.map((p, i) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = p.name;
    li.append(name);

    if (revealed) {
      const got = points(game.guesses[i], s.year);
      const verdict = document.createElement('span');
      verdict.className = `verdict ${got ? 'good' : 'bad'}`;
      verdict.textContent = `${game.guesses[i]} · ${got ? `+${got}` : '0'}`;
      li.append(verdict);
      return li;
    }

    const stepper = document.createElement('div');
    stepper.className = 'stepper';
    const minus = document.createElement('button');
    minus.type = 'button';
    minus.textContent = '−';
    minus.setAttribute('aria-label', `${p.name}: one year earlier`);
    const input = document.createElement('input');
    input.type = 'number';
    input.inputMode = 'numeric';
    input.min = minYear;
    input.max = maxYear;
    input.placeholder = 'Year';
    input.value = game.guesses[i] ?? '';
    input.setAttribute('aria-label', `${p.name}'s guess, ${minYear} to ${maxYear}`);
    const plus = document.createElement('button');
    plus.type = 'button';
    plus.textContent = '+';
    plus.setAttribute('aria-label', `${p.name}: one year later`);
    const update = () => {
      const g = game.guesses[i];
      minus.disabled = g !== null && g <= minYear;
      plus.disabled = g !== null && g >= maxYear;
      els.lockBtn.disabled = !readyToLock(game);
      save();
    };
    const set = (year) => {
      game.guesses[i] = year === null ? null : clamp(year);
      input.value = game.guesses[i] ?? '';
      update();
    };
    // From a blank guess, the buttons start in the middle of the range.
    minus.addEventListener('click', () => set(game.guesses[i] === null ? middle : game.guesses[i] - 1));
    plus.addEventListener('click', () => set(game.guesses[i] === null ? middle : game.guesses[i] + 1));
    // While typing, count a full four-digit year; tidy it into range on leaving the box.
    input.addEventListener('input', () => {
      const year = parseInt(input.value, 10);
      game.guesses[i] = input.value.length >= 4 && Number.isFinite(year) ? clamp(year) : null;
      update();
    });
    input.addEventListener('change', () => {
      const year = parseInt(input.value, 10);
      set(Number.isFinite(year) ? year : null);
    });
    if (game.guesses[i] === undefined) game.guesses[i] = null;
    minus.disabled = game.guesses[i] !== null && game.guesses[i] <= minYear;
    plus.disabled = game.guesses[i] !== null && game.guesses[i] >= maxYear;
    stepper.append(minus, input, plus);
    li.append(stepper);
    return li;
  }));
}

els.lockBtn.addEventListener('click', () => {
  const game = state.game;
  const s = song(game.current);
  if (game.mode === 'timeline') {
    const player = game.players[game.turn];
    const cards = [...player.cards].sort(byYear);
    const before = cards[game.slot - 1];
    const after = cards[game.slot];
    const good = (before === undefined || SONGS[before][0] <= s.year)
      && (after === undefined || SONGS[after][0] >= s.year);
    if (good) player.cards.push(game.current);
    else {
      player.missed = (player.missed || 0) + 1;
      player.wrong = [...(player.wrong || []), game.current];
    }
    game.result = { good, text: good ? 'Nailed it! The card is yours.' : 'Not quite. The card goes back.' };
    // As in Hitster: once someone reaches the target, everyone else gets one
    // last turn before the game ends.
    if (good && !game.lastRound && player.cards.length >= game.target) {
      game.lastRound = { left: game.players.length - 1, by: game.turn };
      if (game.lastRound.left) game.result.text = `Nailed it! ${player.name} has ${player.cards.length} cards. Everyone else gets one last turn.`;
    }
  } else {
    // Read any year still being typed before scoring.
    const active = document.activeElement;
    if (active && active.matches('.stepper input')) active.dispatchEvent(new Event('change'));
    const scores = game.guesses.map((g) => points(g, s.year));
    game.players.forEach((p, i) => {
      p.score += scores[i];
      if (!scores[i]) p.missed = (p.missed || 0) + 1;
      const list = scores[i] ? 'scored' : 'wrong';
      p[list] = [...(p[list] || []), game.current];
      p.guessed = { ...p.guessed, [game.current]: game.guesses[i] };
    });
    const exact = game.players.filter((_, i) => scores[i] === 3).map((p) => p.name);
    game.result = {
      good: scores.some((n) => n > 0),
      text: exact.length ? `Spot on: ${exact.join(', ')}!` : scores.some((n) => n > 0) ? 'Close!' : 'Nobody got close.',
    };
  }
  game.phase = 'reveal';
  save();
  renderPlay();
  // Only if we're still revealing this song: the artwork can arrive after
  // Next turn has moved on, and must not show on the new mystery song.
  const revealed = game.current;
  getMedia(revealed).then((m) => {
    if (state.game === game && game.current === revealed && game.phase === 'reveal' && m.art) showArt(m.art);
  }).catch(() => {});
});

function isGameOver() {
  const game = state.game;
  if (game.mode === 'timeline') return (game.lastRound && game.lastRound.left === 0) || game.deck.length === 0;
  return game.round >= game.target || game.deck.length === 0;
}

els.nextBtn.addEventListener('click', () => {
  const game = state.game;
  if (isGameOver()) {
    game.over = true;
    save();
    stopAudio();
    renderWin();
    return;
  }
  if (game.mode === 'timeline') {
    game.turn = (game.turn + 1) % game.players.length;
    if (game.turn === 0) game.round++;
    if (game.lastRound) game.lastRound.left--;
  } else {
    game.round++;
  }
  game.current = game.deck.pop();
  game.phase = 'guess';
  game.slot = null;
  game.guesses = game.players.map(() => null);
  game.result = null;
  save();
  renderPlay();
  autoplay = true;
  loadCurrentSong();
  window.scrollTo(0, 0);
});

els.quitBtn.addEventListener('click', () => els.confirmDialog.showModal());
els.confirmDialog.addEventListener('close', () => {
  if (els.confirmDialog.returnValue !== 'ok') return;
  stopAudio();
  state.game = null;
  save();
  renderSetup();
  show(els.setupScreen);
});

// ---- Winner ----

// A card whose song plays when it's tapped. The cover is a button, so it also
// works from a keyboard; its taps reach the card like any other.
function playableCard(i, note) {
  const card = cardItem(i, 'playable', note);
  const cover = document.createElement('button');
  cover.type = 'button';
  cover.className = 'cover';
  cover.dataset.song = i;
  showCover(cover, covers.get(i));
  card.querySelector('.cover').replaceWith(cover);
  markPlaying(card, false);
  card.addEventListener('click', () => {
    card.querySelector('.a').textContent = note ? `${note} · ${song(i).artist}` : song(i).artist;
    toggleReplay(card, i);
  });
  return card;
}

// A player's songs, shown when their name is tapped on the winner screen.
function playerSongs(p, mode) {
  const groups = mode === 'timeline'
    ? [['Timeline', p.cards, 'right'], ['Missed', p.wrong, 'wrong']]
    : [['Scored points', p.scored, 'right'], ['Missed', p.wrong, 'wrong']];
  const box = document.createElement('div');
  box.className = 'player-songs';
  for (const [label, songs, kind] of groups) {
    if (!songs || !songs.length) continue;
    const title = document.createElement('p');
    title.className = `panel-title ${kind}`;
    title.textContent = `${label} (${songs.length})`;
    const list = document.createElement('ol');
    list.className = 'timeline';
    list.append(...[...songs].sort(byYear).map((i) => {
      const guess = mode === 'year' && p.guessed && p.guessed[i];
      return playableCard(i, guess ? `Guessed ${guess}` : '');
    }));
    box.append(title, list);
  }
  // Games saved before songs were recorded have nothing to list.
  if (!box.children.length) {
    const none = document.createElement('p');
    none.className = 'help';
    none.textContent = 'No songs to show.';
    box.append(none);
  }
  return box;
}

function renderWin() {
  const game = state.game;
  const scoreOf = (p) => (game.mode === 'timeline' ? p.cards.length : p.score);
  const ranked = [...game.players].sort((a, b) => scoreOf(b) - scoreOf(a));
  const best = scoreOf(ranked[0]);
  const winners = ranked.filter((p) => scoreOf(p) === best).map((p) => p.name);
  const unit = game.mode === 'timeline' ? 'cards' : 'points';

  els.winnerName.textContent = winners.length > 1 ? `It's a tie!` : game.players.length > 1 ? `${winners[0]} wins!` : 'Game over!';
  els.winnerNote.textContent = winners.length > 1 ? `${winners.join(' & ')} with ${best} ${unit}` : `${best} ${unit}`;
  els.standings.replaceChildren(...ranked.map((p) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = p.name;
    const pts = document.createElement('span');
    pts.className = 'pts';
    pts.textContent = `${scoreOf(p)} ${unit}`;
    const missed = document.createElement('span');
    missed.className = 'missed';
    missed.textContent = `${p.missed || 0} missed`;
    const right = document.createElement('span');
    right.className = 'standing-scores';
    right.append(pts, missed);
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.append(name, right);
    details.append(summary, playerSongs(p, game.mode));
    details.addEventListener('toggle', () => {
      if (details.open) loadCovers([...p.cards, ...(p.scored || []), ...(p.wrong || [])]);
      else if (replayCard && details.contains(replayCard)) stopReplay();
    });
    li.append(details);
    return li;
  }));
  show(els.winScreen);
}

els.againBtn.addEventListener('click', startGame);
els.newGameBtn.addEventListener('click', () => {
  state.game = null;
  save();
  renderSetup();
  show(els.setupScreen);
});

// ---- Start up ----

renderSetup();
if (state.game && state.game.over) renderWin();
else show(els.setupScreen);

// ---- Offline support ----

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline caching unavailable */ });
  });
}
