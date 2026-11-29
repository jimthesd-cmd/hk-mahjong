import { act, newHand, nextHand, type Action } from '../engine/game';
import { chooseClaim, chooseTurnAction } from '../engine/ai';
import { PLAY_TILES, sameTile, tileName, type PlayTile, type Seat, type Tile } from '../engine/tiles';
import './table.css';

const names = ['你', '下家', '對家', '上家'];
const winds = { east: '東', south: '南', west: '西', north: '北' };
const settings = { minFaan: 3, faanCap: 10, sevenPairs: false, flowersOn: true };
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
  let state = newHand({ dealer: 0, roundWind: 'east', settings });
  let selected: PlayTile | null = null;
  let selectedIndex = -1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  const scores = [0, 0, 0, 0];
  const app = element('main', 'table');
  app.setAttribute('aria-label', '香港麻雀牌桌');
  document.body.append(app);

  function decide(action: Action): void {
    if (state.pending.kind === 'handOver') return;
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
    if (state.pending.kind === 'handOver') {
      const result = state.pending.result;
      const overlay = element('div', 'overlay');
      const dialog = element('section', 'result');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-label', '本局結果');
      dialog.append(element('h1', '', result.winner === null ? '流局' : `${names[result.winner]}贏咗`));
      const next = button('新一局', () => {
        state = newHand({ ...nextHand(result, state.dealer, state.roundWind), settings });
        settled = false;
        selected = null;
        selectedIndex = -1;
        update();
      });
      dialog.append(next);
      overlay.append(dialog);
      app.append(overlay);
      next.focus();
    }
  }

  function update(): void {
    // Only forced passes are immediate; every computer decision gets a visible pause.
    while (state.pending.kind === 'claim' && state.pending.seat === 0 &&
      state.pending.options.length === 1 && state.pending.options[0] === 'pass') act(state, 0, { type: 'pass' });
    if (state.pending.kind === 'handOver' && !settled) {
      state.pending.result.payments.forEach((payment, seat) => { scores[seat] += payment; });
      settled = true;
    }
    render();
    const pending = state.pending;
    if (pending.kind !== 'handOver' && pending.seat !== 0) {
      timer = setTimeout(() => decide(pending.kind === 'claim'
        ? chooseClaim(state, pending.seat, Math.random, '容易')
        : chooseTurnAction(state, pending.seat, Math.random, '容易')), 700);
    }
  }
  update();
}
