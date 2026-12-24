import { Rng } from '../rng.ts';
import { Ball, type Board, type Tuning, World } from './physics.ts';
import { type GameEvent, type GameState, type Mouthful, PachiGame, type PachiSpec, TICKS } from './game.ts';

/** the launcher: one ball every 0.6 s (rule: at most 100 a minute) */
export const SHOT_TICKS = 0.6 * TICKS;

export type TableEvent = GameEvent | { t: 'shot' } | { t: 'gone'; ball: Ball; into: string };
export interface TableState {
  v: 1;
  game: GameState;
  balls: Ball[];
  nextId: number;
  spins: World['spins'];
  /** ticks until the next shot may leave */
  wait: number;
  hand: number[];
}

/** nails, balls and draws together: what the front shows and what is saved */
export class Table {
  readonly world: World;
  readonly game: PachiGame;
  private readonly jitter: number;
  private hand: Rng;
  private wait = 0;
  /** the handle's strength (mm/s), 0 = let go */
  power = 0;

  constructor(board: Board, spec: PachiSpec, seed: number, jitter: number, tuning?: Tuning, state?: TableState) {
    this.world = new World(board, tuning);
    this.jitter = jitter;
    // the hand's own stream, so that how a player shoots does not move the draws
    this.hand = state ? Rng.from(state.hand) : new Rng(seed ^ 0x5bd1e995);
    this.game = new PachiGame(spec, seed, state?.game);
    if (!state) return;
    this.wait = state.wait;
    this.world.restore(state.balls, state.nextId, state.spins);
    this.world.open = new Set(this.game.s.open);
  }

  save(): TableState {
    const { world } = this;
    return { v: 1, game: this.game.save(), balls: world.balls.map((b) => ({ ...b })), nextId: world.nextId, spins: world.spins.map((s) => ({ ...s })), wait: this.wait, hand: this.hand.words() };
  }

  step(): TableEvent[] {
    const { world, game } = this;
    const out: TableEvent[] = game.tick(1);
    if (this.wait > 0) this.wait--;
    if (this.power > 0 && this.wait === 0 && game.s.phase !== 'complete') {
      // a bell-shaped error from four even numbers
      let e = -2;
      for (let i = 0; i < 4; i++) e += this.hand.next() / 4294967296;
      world.launch(this.power * (1 + e * 1.732 * this.jitter));
      game.shoot();
      this.wait = SHOT_TICKS;
      out.push({ t: 'shot' });
    }
    for (const { ball, id } of world.step()) {
      out.push({ t: 'gone', ball, into: id });
      if (id === 'foul') game.foul();
      else if (id !== 'out') out.push(...game.enter(id as Mouthful));
    }
    if (out.length) world.open = new Set(game.s.open);
    return out;
  }
}
