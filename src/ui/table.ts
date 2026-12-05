import { act, newHand, nextHand, type Action, type Pending } from '../engine/game';
import { chooseClaim, chooseTurnAction } from '../engine/ai';
import { PLAY_TILES, sameTile, tileName, type PlayTile, type Seat, type Tile } from '../engine/tiles';
import './table.css';

const names = ['你', '下家', '對家', '上家'];
const winds = { east: '東', south: '南', west: '西', north: '北' };
interface Settings {
  minFaan: number;
  faanCap: number;
  sevenPairs: boolean;
  flowersOn: boolean;
  difficulty: '容易' | '普通' | '困難';
  sound: boolean;
}
interface SavedGame {
  scores: number[];
  dealer: Seat;
  roundWind: keyof typeof winds;
  roundStartDealer: Seat;
}
const defaults: Settings = { minFaan: 3, faanCap: 10, sevenPairs: false,
  flowersOn: true, difficulty: '普通', sound: true };

function readStored<T>(key: string): Partial<T> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Partial<T> : {};
  } catch { return {}; }
}

function saveStored(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Continue in memory. */ }
}

interface GameRecord { score: number; date: string; }

function loadRecords(): GameRecord[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem('mj.records') ?? '[]');
    return Array.isArray(value) ? value.filter((record): record is GameRecord => record !== null &&
      typeof record === 'object' && Number.isFinite(record.score) && typeof record.date === 'string') : [];
  } catch { return []; }
}

function loadSettings(): Settings {
  const saved = readStored<Settings>('mj.settings');
  const faanCap = Number.isInteger(saved.faanCap) && saved.faanCap! >= 8 && saved.faanCap! <= 13
    ? saved.faanCap! : defaults.faanCap;
  return {
    faanCap,
    minFaan: Number.isInteger(saved.minFaan) && saved.minFaan! >= 0 && saved.minFaan! <= faanCap
      ? saved.minFaan! : defaults.minFaan,
    sevenPairs: typeof saved.sevenPairs === 'boolean' ? saved.sevenPairs : defaults.sevenPairs,
    flowersOn: typeof saved.flowersOn === 'boolean' ? saved.flowersOn : defaults.flowersOn,
    difficulty: saved.difficulty === '容易' || saved.difficulty === '普通' || saved.difficulty === '困難'
      ? saved.difficulty : defaults.difficulty,
    sound: typeof saved.sound === 'boolean' ? saved.sound : defaults.sound,
  };
}

const asset = (name: string) => `${import.meta.env.BASE_URL}tiles/${name}.svg`;

function symbol(tile: Tile): string {
  switch (tile.kind) {
    case 'suit': return { characters: 'Man', dots: 'Pin', bamboo: 'Sou' }[tile.suit] + tile.rank;
    case 'wind': return { east: 'Ton', south: 'Nan', west: 'Shaa', north: 'Pei' }[tile.wind];
    case 'dragon': return { red: 'Chun', green: 'Hatsu', white: 'Haku' }[tile.dragon];
    case 'flower': return (tile.group === 'flowers' ? 'Flower' : 'Season') + tile.seat;
  }
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function tileView(tile?: Tile): HTMLSpanElement {
  const node = element('span', 'tile');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', tile ? tileName(tile) : '牌背');
  for (const name of tile ? ['Front', symbol(tile)] : ['Back']) {
    const img = document.createElement('img');
    img.src = asset(name);
    img.alt = '';
    img.draggable = false;
    node.append(img);
  }
  return node;
}

function button(label: string, action: () => void): HTMLButtonElement {
  const node = element('button', 'action', label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

export function startTable(): void {
  const settings = loadSettings();
  const saved = readStored<SavedGame>('mj.game');
  const isSeat = (value: unknown): value is Seat => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 3;
  const dealer = isSeat(saved.dealer) ? saved.dealer : 0;
  const roundWind = saved.roundWind === 'south' || saved.roundWind === 'west' || saved.roundWind === 'north'
    ? saved.roundWind : 'east';
  let state = newHand({ dealer, roundWind, settings,
    roundStartDealer: isSeat(saved.roundStartDealer) ? saved.roundStartDealer : dealer });
  let selected: PlayTile | null = null;
  let selectedIndex = -1;
  let audio: AudioContext | undefined;
  let soundedPending: typeof state.pending | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  const scores: number[] = Array.isArray(saved.scores) && saved.scores.length === 4 &&
    saved.scores.every(score => typeof score === 'number' && Number.isFinite(score))
    ? [...saved.scores] : [0, 0, 0, 0];
  let settingsOpen = false;
  const app = element('main', 'table');
  app.setAttribute('aria-label', '香港麻雀牌桌');
  document.body.append(app);

  function unlockAudio(): void {
    if (!settings.sound) return;
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') void audio.resume().catch(() => {});
    } catch { /* Audio may be unavailable; play continues silently. */ }
  }
  app.addEventListener('pointerdown', unlockAudio);
  app.addEventListener('keydown', unlockAudio);

  const clips: Record<string, HTMLAudioElement | undefined> = {};
  /** Plays a Kenney clip from public/sounds; falls back to a generated tone if the browser cannot play it. */
  function playClip(name: 'discard' | 'alert' | 'win', fallback: () => void): void {
    if (!settings.sound) return;
    try {
      const clip = clips[name] ??= new Audio(`sounds/${name}.ogg`);
      clip.currentTime = 0;
      void clip.play().catch(fallback);
    } catch { fallback(); }
  }

  function tones(notes: number[], duration: number, volume = 0.045): void {
    if (!settings.sound || !audio || audio.state !== 'running') return;
    notes.forEach((frequency, index) => {
      const oscillator = audio!.createOscillator();
      const gain = audio!.createGain();
      const start = audio!.currentTime + index * duration;
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration - 0.01);
      oscillator.connect(gain);
      gain.connect(audio!.destination);
      oscillator.start(start);
      oscillator.stop(start + duration);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    });
  }

  function humanTiles(): { tiles: PlayTile[]; drawn: PlayTile | null } {
    const tiles = [...state.players[0].tiles];
    const drawn = state.pending.kind === 'turn' && state.pending.seat === 0 ? state.drawnTile : null;
    const index = drawn ? tiles.indexOf(drawn) : -1;
    if (index >= 0) tiles.splice(index, 1);
    tiles.sort((a, b) => PLAY_TILES.findIndex(tile => sameTile(tile, a)) -
      PLAY_TILES.findIndex(tile => sameTile(tile, b)));
    if (index >= 0) tiles.push(drawn!);
    return { tiles, drawn: index >= 0 ? drawn : null };
  }

  function saveGame(): void {
    const rotation = state.pending.kind === 'handOver'
      ? nextHand(state.pending.result, state.dealer, state.roundWind)
      : { dealer: state.dealer, roundWind: state.roundWind, roundStartDealer: state.roundStartDealer };
    saveStored('mj.game', { ...rotation, scores });
  }

  /** Says a claim or win aloud with the device's Cantonese (zh-HK) voice, when 聲音 is on. */
  function say(text: string): void {
    if (!settings.sound || !('speechSynthesis' in window)) return;
    try {
      const voice = speechSynthesis.getVoices().find(v => /zh[-_]HK|yue/i.test(v.lang));
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-HK';
      utterance.rate = 0.9;
      if (voice) utterance.voice = voice;
      speechSynthesis.cancel();
      speechSynthesis.speak(utterance);
    } catch { /* No speech on this device; play continues silently. */ }
  }
  const meldSignature = () => state.players.map(player => player.melds.map(set => set.kind).join(','));

  function decide(action: Action): void {
    if (settingsOpen || state.pending.kind === 'handOver') return;
    clearTimeout(timer);
    const before = meldSignature();
    act(state, state.pending.seat, action);
    if (action.type === 'discard') playClip('discard', () => tones([280], 0.07, 0.025));
    const after = meldSignature();
    const changed = after.findIndex((melds, seat) => melds !== before[seat]);
    const now = state.pending as Pending; // act() changed it after the earlier check
    if (now.kind === 'handOver' && now.result.winner !== null) {
      const result = now.result;
      say(result.items.some(item => item.name === '花糊' || item.name === '八仙過海') ? '花糊'
        : result.discarder === null ? '自摸' : '食糊');
    } else if (changed !== -1) {
      const kind = state.players[changed].melds.at(-1)?.kind;
      const kongAdded = after[changed].split('kong').length > before[changed].split('kong').length;
      say(kongAdded ? '槓' : kind === 'chow' ? '上' : kind === 'pung' ? '碰' : '槓');
    }
    selected = null;
    selectedIndex = -1;
    update();
  }

  function discards(seat: Seat): HTMLElement {
    const grid = element('div', 'discards');
    grid.setAttribute('aria-label', `${names[seat]}打出的牌`);
    const tiles = state.players[seat].discards;
    tiles.forEach((tile, index) => {
      const view = tileView(tile);
      if (index === tiles.length - 1) view.classList.add('newest');
      grid.append(view);
    });
    return grid;
  }

  function seatView(seat: Seat): HTMLElement {
    const player = state.players[seat];
    const panel = element('section', `seat seat-${seat}`);
    const title = element('h2', '', `${names[seat]}　${winds[player.wind]}　${scores[seat] > 0 ? '+' : ''}${scores[seat]}`);
    if (seat === state.dealer) title.append(element('strong', 'dealer', '莊'));
    const turnSeat = state.pending.kind === 'handOver' ? null
      : state.pending.kind === 'claim' ? state.claimRound?.discarder ?? state.pending.seat : state.pending.seat;
    if (turnSeat === seat) panel.classList.add('active');
    panel.append(title);
    if (seat !== 0) {
      const backs = element('div', 'backs');
      backs.setAttribute('aria-label', `${names[seat]}手牌 ${player.tiles.length} 隻`);
      player.tiles.forEach(() => backs.append(tileView()));
      panel.append(backs);
    }
    const collections = element('div', 'collections');
    player.melds.forEach(meld => {
      const group = element('div', 'meld');
      group.setAttribute('aria-label', meld.concealed ? '暗槓' : '已上碰槓的牌');
      meld.tiles.forEach((tile, index) => group.append(tileView(
        meld.concealed && seat !== 0 && (index === 0 || index === 3) ? undefined : tile)));
      collections.append(group);
    });
    if (player.flowers.length) {
      const flowers = element('div', 'flowers');
      flowers.setAttribute('aria-label', '花牌');
      player.flowers.forEach(tile => flowers.append(tileView(tile)));
      collections.append(flowers);
    }
    panel.append(collections);
    if (seat !== 0) panel.append(discards(seat));
    return panel;
  }

  function offer(label: string, action: Action, tiles: readonly Tile[] = []): HTMLButtonElement {
    const node = button(label, () => decide(action));
    tiles.forEach(tile => node.append(tileView(tile)));
    return node;
  }

  function humanControls(panel: HTMLElement): void {
    const pending = state.pending;
    const prompt = element('div', 'prompt');
    prompt.setAttribute('role', 'status');
    const actions = element('div', 'actions');
    const isTurn = pending.kind === 'turn' && pending.seat === 0;
    const hand = element('div', 'hand');
    hand.setAttribute('aria-label', '你的手牌');
    const { tiles: sorted, drawn } = humanTiles();
    sorted.forEach((tile, index) => {
      const node = button('', () => {
        selected = tile;
        selectedIndex = index;
        render();
      });
      node.className = 'hand-tile';
      if (drawn && index === sorted.length - 1) node.classList.add('drawn');
      node.disabled = !isTurn;
      node.setAttribute('aria-label', `選擇${tileName(tile)}`);
      node.setAttribute('aria-pressed', String(selectedIndex === index));
      if (selectedIndex === index) node.classList.add('selected');
      node.append(tileView(tile));
      hand.append(node);
    });
    if (pending.kind === 'handOver') prompt.textContent = '本局完結';
    else if (pending.seat !== 0) prompt.textContent = `${names[pending.seat]}${pending.kind === 'claim' ? '考慮上碰槓' : '打牌中'}`;
    else if (pending.kind === 'flower') {
      prompt.textContent = '可以花糊';
      actions.append(offer('花糊', { type: 'win' }), offer('過', { type: 'pass' }));
    } else if (pending.kind === 'claim') {
      const labels = { win: '食糊', pung: '碰', kong: '槓', chow: '上', pass: '過' };
      prompt.textContent = '可以' + pending.options.filter(option => option !== 'pass').map(option => labels[option]).join('、');
      if (state.claimRound) {
        const { tile, discarder, robbingKong } = state.claimRound;
        prompt.prepend(`${names[discarder]}${robbingKong ? '加槓' : '打出'} ${tileName(tile)} — `);
        prompt.append(tileView(tile));
      }
      [...pending.options.filter(option => option !== 'pass'), 'pass' as const].forEach(option => {
        if (option === 'chow') pending.chowOptions.forEach((meld, index) =>
          actions.append(offer('上', { type: 'chow', option: index }, meld.tiles)));
        else actions.append(offer(labels[option], { type: option }));
      });
    } else {
      prompt.textContent = selected ? `已選${tileName(selected)}，請按打牌` : '輪到你，請先選一隻牌';
      if (pending.canSelfDraw) {
        prompt.textContent = '可以自摸，或選牌打出';
        actions.append(offer('自摸', { type: 'win' }));
      }
      pending.concealedKongs.forEach(tile => actions.append(offer('槓（暗槓）', { type: 'concealedKong', tile }, [tile])));
      pending.addedKongs.forEach(tile => actions.append(offer('槓（加槓）', { type: 'addedKong', tile }, [tile])));
      const discard = button('打牌', () => { if (selected) decide({ type: 'discard', tile: selected }); });
      discard.disabled = selected === null;
      actions.append(discard);
    }
    if (!drawn) {
      const slot = element('span', 'hand-tile drawn slot');
      slot.setAttribute('aria-hidden', 'true');
      hand.append(slot);
    }
    panel.append(hand);
    if ((pending.kind === 'claim' || pending.kind === 'flower') && pending.seat === 0) {
      const banner = element('section', 'claim-banner');
      banner.setAttribute('aria-label', '請選擇上碰槓或食糊');
      banner.append(prompt, actions);
      panel.append(banner, element('div', 'prompt'), element('div', 'actions'));
    } else panel.append(prompt, actions);
  }

  function render(): void {
    app.replaceChildren();
    app.append(seatView(2), seatView(3), seatView(1));
    const centre = element('section', 'centre');
    centre.append(element('div', 'round', `${winds[state.roundWind]}圈`),
      element('div', '', `剩餘 ${state.wall.remaining} 隻`), element('div', '', '你 · 打出的牌'), discards(0));
    app.append(centre);
    const human = seatView(0);
    humanControls(human);
    app.append(human);
    app.querySelectorAll<HTMLElement>('.discards').forEach(grid => { grid.scrollTop = grid.scrollHeight; });
    const topButtons = element('div', 'top-buttons');
    const settingsButton = button('設定', openSettings);
    settingsButton.classList.add('settings-button');
    topButtons.append(button('新遊戲', confirmNewGame), button('紀錄', openRecords), settingsButton);
    app.append(topButtons);
    if (state.pending.kind === 'handOver') {
      const result = state.pending.result;
      const overlay = element('div', 'overlay');
      const dialog = element('section', 'result');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-label', '本局結果');
      const flowerWin = result.items.some(item => item.name === '花糊' || item.name === '八仙過海');
      let title = '流局';
      if (result.winner !== null) {
        title = names[result.winner] + (flowerWin ? '花糊' : result.discarder === null ? '自摸' : '食糊');
        if (result.discarder !== null) title += `（${names[result.discarder]}出銃）`;
      }
      dialog.append(element('h1', 'result-title', title));
      const content = element('div', 'result-content');
      dialog.append(content);
      const summary = element('div', 'score-summary');
      if (result.winner !== null) {
        const hand = element('div', 'winning-hand');
        const concealed = element('div', 'winning-group');
        concealed.append(element('h2', '', '手牌'));
        // The engine appends the winning draw/claim to the concealed hand.
        const winningTile = result.tiles.at(-1);
        const sortedTiles = [...result.tiles].sort((a, b) => PLAY_TILES.findIndex(tile => sameTile(tile, a)) -
          PLAY_TILES.findIndex(tile => sameTile(tile, b)));
        sortedTiles.forEach(tile => {
          const view = tileView(tile);
          if (!flowerWin && tile === winningTile) {
            view.classList.add('winning-tile');
            view.setAttribute('aria-label', `${tileName(tile)}，食糊牌`);
          }
          concealed.append(view);
        });
        hand.append(concealed);
        result.melds.forEach(meld => {
          const group = element('div', 'winning-group');
          group.append(element('h2', '', meld.concealed ? '暗槓' : { chow: '上', pung: '碰', kong: '槓' }[meld.kind]));
          meld.tiles.forEach(tile => group.append(tileView(tile)));
          hand.append(group);
        });
        if (result.flowers.length) {
          const flowers = element('div', 'winning-group');
          flowers.append(element('h2', '', '花牌'));
          result.flowers.forEach((tile, index) => {
            const view = tileView(tile);
            if (flowerWin && index === result.flowers.length - 1) {
              view.classList.add('winning-tile');
              view.setAttribute('aria-label', `${tileName(tile)}，花糊牌`);
            }
            flowers.append(view);
          });
          hand.append(flowers);
        }
        content.append(hand, element('p', 'winning-note', '黃框為食糊牌'));
        const faan = element('div', 'faan-items');
        result.items.forEach(item => faan.append(element('div', 'score-line', `${item.name}　${item.faan} 番`)));
        faan.append(element('strong', 'faan-total', `總共 ${result.total} 番${result.isLimit || result.total >= state.settings.faanCap ? '　爆棚' : ''}`));
        summary.append(faan);
      }
      const payments = element('section', 'payments');
      payments.append(element('h2', '', '本局分數'));
      result.payments.forEach((payment, seat) => payments.append(element('div',
        payment > 0 ? 'positive' : payment < 0 ? 'negative' : '', `${names[seat]} ${signed(payment)}`)));
      const totals = element('section', 'totals');
      totals.append(element('h2', '', '累計分數'));
      scores.forEach((score, seat) => totals.append(element('div', '', `${names[seat]} ${signed(score)}`)));
      const balances = element('div', 'score-payments');
      balances.append(payments, totals);
      summary.append(balances);
      content.append(summary);
      const next = button('新一局', () => {
        state = newHand({ ...nextHand(result, state.dealer, state.roundWind), settings });
        settled = false;
        selected = null;
        selectedIndex = -1;
        saveGame();
        update();
      });
      const footer = element('div', 'result-footer');
      footer.append(next);
      dialog.append(footer);
      overlay.append(dialog);
      app.append(overlay);
      next.focus({ preventScroll: true });
    }
  }

  function signed(value: number): string {
    return value < 0 ? `−${Math.abs(value)}` : value > 0 ? `+${value}` : '0';
  }

  /** Opens a full-screen panel like 設定; fill() adds its content and may call close(). */
  function openPanel(title: string, fill: (content: HTMLElement, close: () => void) => void): void {
    clearTimeout(timer);
    settingsOpen = true;
    const overlay = element('div', 'settings-overlay');
    const panel = element('section', 'settings-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', title);
    const header = element('header', 'settings-header');
    const content = element('div', 'settings-content');
    const background = Array.from(app.children) as HTMLElement[];
    background.forEach(node => { node.inert = true; });
    const close = () => {
      settingsOpen = false;
      overlay.remove();
      background.forEach(node => { node.inert = false; });
      update();
    };
    const closeButton = button('關閉', close);
    header.append(element('h1', '', title), closeButton);
    panel.append(header, content);
    overlay.append(panel);
    app.append(overlay);
    fill(content, close);
    closeButton.focus({ preventScroll: true });
    overlay.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); close(); } });
  }

  function formatDate(date: string): string {
    const [year, month, day] = date.split('-').map(Number);
    return `${year}年${month}月${day}日`;
  }

  function confirmNewGame(): void {
    openPanel('新遊戲', (content, close) => {
      content.append(element('p', 'panel-message', '確定開始新遊戲？'),
        element('p', 'panel-message', `你今次總分 ${signed(scores[0])} 會記入紀錄，四家分數重設為 0，由東圈開始。`));
      const area = element('div', 'reset-area');
      area.append(button('確定', () => {
        if (scores.some(score => score !== 0)) {
          const now = new Date();
          const date = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
          const records = [...loadRecords(), { score: scores[0], date }].sort((a, b) => b.score - a.score).slice(0, 10);
          saveStored('mj.records', records);
        }
        scores.fill(0);
        state = newHand({ dealer: 0, roundWind: 'east', roundStartDealer: 0, settings });
        settled = false;
        selected = null;
        selectedIndex = -1;
        saveGame();
        close();
      }), button('取消', close));
      content.append(area);
    });
  }

  function openRecords(): void {
    openPanel('最高分紀錄', content => {
      const records = loadRecords();
      if (!records.length) {
        content.append(element('p', 'panel-message', '未有紀錄。按「新遊戲」時，你的總分會記入這裏。'));
        return;
      }
      const list = element('ol', 'records');
      records.forEach(record => {
        const row = element('li', 'record-row');
        row.append(element('strong', record.score < 0 ? 'negative' : 'positive', signed(record.score)),
          element('span', '', formatDate(record.date)));
        list.append(row);
      });
      content.append(list);
    });
  }

  function openSettings(): void {
    clearTimeout(timer);
    settingsOpen = true;
    const overlay = element('div', 'settings-overlay');
    const panel = element('section', 'settings-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', '設定');
    const header = element('header', 'settings-header');
    header.append(element('h1', '', '設定'));
    const content = element('div', 'settings-content');
    content.append(element('p', '', '新設定由下一局開始'));
    panel.append(header, content);
    const background = Array.from(app.children) as HTMLElement[];
    background.forEach(node => { node.inert = true; });
    const refreshers: (() => void)[] = [];
    const save = () => {
      settings.minFaan = Math.min(settings.minFaan, settings.faanCap);
      saveStored('mj.settings', settings);
      refreshers.forEach(refresh => refresh());
    };
    const stepper = (label: string, key: 'minFaan' | 'faanCap', low: number, high: () => number) => {
      const row = element('div', 'setting-row');
      row.append(element('strong', '', label));
      const controls = element('div', 'setting-options');
      const value = element('output', 'setting-number');
      value.setAttribute('aria-live', 'polite');
      const minus = button('−', () => { settings[key] = Math.max(low, settings[key] - 1); save(); });
      const plus = button('+', () => { settings[key] = Math.min(high(), settings[key] + 1); save(); });
      minus.setAttribute('aria-label', `減少${label}`);
      plus.setAttribute('aria-label', `增加${label}`);
      refreshers.push(() => {
        value.textContent = String(settings[key]);
        minus.disabled = settings[key] <= low;
        plus.disabled = settings[key] >= high();
      });
      controls.append(minus, value, plus);
      row.append(controls);
      content.append(row);
    };
    stepper('最少番數', 'minFaan', 0, () => settings.faanCap);
    stepper('番數上限', 'faanCap', 8, () => 13);
    const toggles = (label: string, options: readonly string[], current: () => string, change: (value: string) => void) => {
      const row = element('div', 'setting-row');
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', label);
      row.append(element('strong', '', label));
      const controls = element('div', 'setting-options');
      options.forEach(option => {
        const node = button(option, () => { change(option); save(); });
        refreshers.push(() => {
          node.setAttribute('aria-pressed', String(current() === option));
          node.classList.toggle('chosen', current() === option);
        });
        controls.append(node);
      });
      row.append(controls);
      content.append(row);
    };
    toggles('七對子', ['開', '關'], () => settings.sevenPairs ? '開' : '關', value => { settings.sevenPairs = value === '開'; });
    toggles('花牌', ['開', '關'], () => settings.flowersOn ? '開' : '關', value => { settings.flowersOn = value === '開'; });
    toggles('電腦難度', ['容易', '普通', '困難'], () => settings.difficulty, value => { settings.difficulty = value as Settings['difficulty']; });
    toggles('聲音', ['開', '關'], () => settings.sound ? '開' : '關', value => {
      settings.sound = value === '開';
      if (settings.sound) unlockAudio();
      else if (audio) void audio.suspend().catch(() => {});
    });
    refreshers.forEach(refresh => refresh());
    const resetArea = element('div', 'reset-area');
    const reset = button('重設分數', () => {
      const confirm = button('確定', () => {
        scores.fill(0);
        saveGame();
        resetArea.replaceChildren(reset, element('p', '', '分數已重設'));
        reset.focus();
      });
      const cancel = button('取消', () => { resetArea.replaceChildren(reset); reset.focus(); });
      resetArea.replaceChildren(element('p', '', '確定重設所有分數？'), confirm, cancel);
      confirm.focus();
    });
    resetArea.append(reset);
    const close = button('關閉', () => {
      settingsOpen = false;
      overlay.remove();
      background.forEach(node => { node.inert = false; });
      update();
      app.querySelector<HTMLButtonElement>('.settings-button')?.focus();
    });
    content.append(resetArea);
    header.append(close);
    overlay.append(panel);
    app.append(overlay);
    close.focus({ preventScroll: true });
    // Keep keyboard focus within the full-screen settings panel.
    overlay.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); close.click(); }
      if (event.key !== 'Tab') return;
      const controls = Array.from(panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  }

  function update(): void {
    // Only forced passes are immediate; every computer decision gets a visible pause.
    while (state.pending.kind === 'claim' && state.pending.seat === 0 &&
      state.pending.options.length === 1 && state.pending.options[0] === 'pass') act(state, 0, { type: 'pass' });
    if (state.pending.kind === 'handOver' && !settled) {
      state.pending.result.payments.forEach((payment, seat) => { scores[seat] += payment; });
      settled = true;
      if (state.pending.result.winner === 0) playClip('win', () => tones([523, 659, 784, 1047], 0.13));
      saveGame();
    }
    render();
    const pending = state.pending;
    if (pending !== soundedPending) {
      if (pending.kind !== 'handOver' && pending.seat === 0 &&
        (pending.kind === 'claim' || pending.kind === 'flower' || pending.canSelfDraw)) playClip('alert', () => tones([659, 880], 0.15));
      soundedPending = pending;
    }
    if (pending.kind !== 'handOver' && pending.seat !== 0) {
      // A computer pass on a discard is instant; real moves keep a short visible pause.
      const choice = pending.kind === 'claim'
        ? chooseClaim(state, pending.seat, Math.random, settings.difficulty)
        : chooseTurnAction(state, pending.seat, Math.random, settings.difficulty);
      timer = setTimeout(() => decide(choice), choice.type === 'pass' ? 0 : 450);
    }
  }
  saveGame();
  update();
}
