import { Rng } from '../rng.ts';
import { Ball, type Board, type Tuning, World } from './physics.ts';
import { Purse, type PurseEvent, type PurseState } from './purse.ts';
import { type GameEvent, type GameState, type Mouthful, PachiGame, type PachiSpec, TICKS } from './game.ts';

/** the launcher: one ball every 0.6 s (rule: at most 100 a minute) */
export const SHOT_TICKS = 0.6 * TICKS;

/** how far the handle turns (degrees), and the ball's speed (mm/s) it gives there; near its rest it does not shoot */
export const TURN = 117;
export const strength = (angle: number) => (angle < 8 ? 0 : 2400 + (1300 * (angle - 8)) / (TURN - 8));

export type TableEvent = GameEvent | PurseEvent | { t: 'shot' } | { t: 'gone'; ball: Ball; into: string };
export interface TableState {
  v: 1;
  game: GameState;
  balls: Ball[];
  nextId: number;
  spins: World['spins'];
  /** ticks until the next shot may leave */
  wait: number;
  hand: number[];
  purse?: PurseState;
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
  /** the player's balls; without it shots cost nothing (tests of the board) */
  purse: Purse | null = null;

  constructor(board: Board, spec: PachiSpec, seed: number, jitter: number, tuning?: Tuning, state?: TableState) {
    this.world = new World(board, tuning);
    this.jitter = jitter;
    // the hand's own stream, so that how a player shoots does not move the draws
    this.hand = state ? Rng.from(state.hand) : new Rng(seed ^ 0x5bd1e995);
    this.game = new PachiGame(spec, seed, state?.game);
    if (!state) return;
    this.wait = state.wait;
    if (state.purse) this.purse = new Purse(state.purse);
    this.world.restore(state.balls, state.nextId, state.spins);
    this.world.open = new Set(this.game.s.open);
  }

  save(): TableState {
    const { world } = this;
    return { v: 1, game: this.game.save(), balls: world.balls.map((b) => ({ ...b })), nextId: world.nextId, spins: world.spins.map((s) => ({ ...s })), wait: this.wait, hand: this.hand.words(), ...(this.purse && { purse: this.purse.save() }) };
  }

  step(): TableEvent[] {
    const { world, game, purse } = this;
    const out: TableEvent[] = game.tick(1);
    if (this.wait > 0) this.wait--;
    if (this.power > 0 && this.wait === 0 && game.s.phase !== 'complete' && (!purse || purse.take())) {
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
      if (id === 'foul') {
        game.foul();
        if (purse) out.push(purse.foul());
      } else if (id !== 'out') out.push(...game.enter(id as Mouthful));
    }
    if (purse) {
      for (const e of out) if (e.t === 'pay') purse.owe(e.balls);
      out.push(...purse.tick());
    }
    if (out.length) world.open = new Set(game.s.open);
    return out;
  }
}
