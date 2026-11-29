import { act, newHand, nextHand, type Action } from '../engine/game';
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
  flowersOn: true, difficulty: '容易', sound: true };

function readStored<T>(key: string): Partial<T> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Partial<T> : {};
  } catch { return {}; }
}

function saveStored(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Continue in memory. */ }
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
    difficulty: saved.difficulty === '普通' || saved.difficulty === '困難' ? saved.difficulty : '容易',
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
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  const scores: number[] = Array.isArray(saved.scores) && saved.scores.length === 4 &&
    saved.scores.every(score => typeof score === 'number' && Number.isFinite(score))
    ? [...saved.scores] : [0, 0, 0, 0];
  let settingsOpen = false;
  const app = element('main', 'table');
  app.setAttribute('aria-label', '香港麻雀牌桌');
  document.body.append(app);

  function saveGame(): void {
    const rotation = state.pending.kind === 'handOver'
      ? nextHand(state.pending.result, state.dealer, state.roundWind)
      : { dealer: state.dealer, roundWind: state.roundWind, roundStartDealer: state.roundStartDealer };
    saveStored('mj.game', { ...rotation, scores });
  }

  function decide(action: Action): void {
    if (settingsOpen || state.pending.kind === 'handOver') return;
    clearTimeout(timer);
    act(state, state.pending.seat, action);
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
    if (state.pending.kind !== 'handOver' && state.pending.seat === seat) panel.classList.add('active');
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
    const sorted = [...state.players[0].tiles].sort((a, b) =>
      PLAY_TILES.findIndex(tile => sameTile(tile, a)) - PLAY_TILES.findIndex(tile => sameTile(tile, b)));
    sorted.forEach((tile, index) => {
      const node = button('', () => {
        selected = tile;
        selectedIndex = index;
        render();
      });
      node.className = 'hand-tile';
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
      if (state.claimRound) prompt.append('：', tileView(state.claimRound.tile));
      pending.options.forEach(option => {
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
    panel.append(hand, prompt, actions);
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
    const settingsButton = button('設定', openSettings);
    settingsButton.classList.add('settings-button');
    app.append(settingsButton);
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
      dialog.append(element('h1', '', title));
      if (result.winner !== null) {
        const hand = element('div', 'winning-hand');
        const concealed = element('div', 'winning-group');
        concealed.append(element('h2', '', '手牌'));
        // The engine appends the winning draw/claim to the concealed hand.
        result.tiles.forEach((tile, index) => {
          const view = tileView(tile);
          if (!flowerWin && index === result.tiles.length - 1) {
            view.classList.add('winning-tile');
            view.setAttribute('aria-label', `${tileName(tile)}，食糊牌`);
          }
          concealed.append(view);
        });
        hand.append(concealed);
        result.melds.forEach(meld => {
          const group = element('div', 'winning-group');
          group.append(element('h2', '', meld.concealed ? '暗槓' : '上碰槓'));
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
        dialog.append(hand, element('p', '', '黃框為食糊牌'));
        const faan = element('div', 'faan-items');
        result.items.forEach(item => faan.append(element('div', 'score-line', `${item.name}　${item.faan} 番`)));
        faan.append(element('strong', 'faan-total', `總共 ${result.total} 番${result.isLimit || result.total >= state.settings.faanCap ? '　爆棚' : ''}`));
        dialog.append(faan);
      }
      const payments = element('section', 'payments');
      payments.append(element('h2', '', '本局分數'));
      result.payments.forEach((payment, seat) => payments.append(element('div',
        payment > 0 ? 'positive' : payment < 0 ? 'negative' : '', `${names[seat]} ${signed(payment)}`)));
      const totals = element('section', 'totals');
      totals.append(element('h2', '', '累計分數'));
      scores.forEach((score, seat) => totals.append(element('div', '', `${names[seat]} ${signed(score)}`)));
      dialog.append(payments, totals);
      const next = button('新一局', () => {
        state = newHand({ ...nextHand(result, state.dealer, state.roundWind), settings });
        settled = false;
        selected = null;
        selectedIndex = -1;
        saveGame();
        update();
      });
      dialog.append(next);
      overlay.append(dialog);
      app.append(overlay);
      next.focus();
    }
  }

  function signed(value: number): string {
    return value < 0 ? `−${Math.abs(value)}` : value > 0 ? `+${value}` : '0';
  }

  function openSettings(): void {
    clearTimeout(timer);
    settingsOpen = true;
    const overlay = element('div', 'settings-overlay');
    const panel = element('section', 'settings-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', '設定');
    panel.append(element('h1', '', '設定'), element('p', '', '新設定由下一局開始'));
    const background = Array.from(app.children) as HTMLElement[];
    background.forEach(node => { node.inert = true; });
    const select = (label: string, options: readonly string[], value: string, change: (value: string) => void) => {
      const row = element('label', 'setting-row', label);
      const control = element('select');
      options.forEach(option => control.append(new Option(option, option)));
      control.value = value;
      control.addEventListener('change', () => {
        change(control.value);
        saveStored('mj.settings', settings);
      });
      row.append(control);
      panel.append(row);
      return control;
    };
    const minimum = select('最少番數', Array.from({ length: settings.faanCap + 1 }, (_, n) => String(n)),
      String(settings.minFaan), value => { settings.minFaan = Number(value); });
    select('番數上限', ['8', '9', '10', '11', '12', '13'], String(settings.faanCap), value => {
      settings.faanCap = Number(value);
      settings.minFaan = Math.min(settings.minFaan, settings.faanCap);
      minimum.replaceChildren(...Array.from({ length: settings.faanCap + 1 }, (_, n) => new Option(String(n), String(n))));
      minimum.value = String(settings.minFaan);
    });
    select('七對子', ['開', '關'], settings.sevenPairs ? '開' : '關', value => { settings.sevenPairs = value === '開'; });
    select('花牌', ['開', '關'], settings.flowersOn ? '開' : '關', value => { settings.flowersOn = value === '開'; });
    select('電腦難度', ['容易', '普通', '困難'], settings.difficulty, value => { settings.difficulty = value as Settings['difficulty']; });
    select('聲音', ['開', '關'], settings.sound ? '開' : '關', value => { settings.sound = value === '開'; });
    panel.append(element('p', '', '聲音功能稍後加入。'));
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
    panel.append(resetArea, close);
    overlay.append(panel);
    app.append(overlay);
    minimum.focus();
    // Keep keyboard focus within the full-screen settings panel.
    overlay.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); close.click(); }
      if (event.key !== 'Tab') return;
      const controls = Array.from(panel.querySelectorAll<HTMLElement>('button, select'));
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
      saveGame();
    }
    render();
    const pending = state.pending;
    if (pending.kind !== 'handOver' && pending.seat !== 0) {
      timer = setTimeout(() => decide(pending.kind === 'claim'
        ? chooseClaim(state, pending.seat, Math.random, settings.difficulty)
        : chooseTurnAction(state, pending.seat, Math.random, settings.difficulty)), 700);
    }
  }
  saveGame();
  update();
}
