import { useEffect, useReducer, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { Lightbulb, ListOrdered, Pause, Play as Resume, Undo2 } from 'lucide-react';
import {
  BOARDS,
  HAND,
  chiefAllowed,
  jumpedPoint,
  applyMove,
  countPieces,
  createGame,
  endChain,
  type AiLevel,
  type BoardId,
  type GameState,
  type Look,
  type Move,
  type Seat,
  type SeatInfo,
} from '@guti-arena/engine';
import { Button } from '@/components/ui/button';
import { askAi } from '@/game/ask-ai';
import { useNum } from '@/game/use-num';
import { usePlace } from '@/game/use-place';
import { useSeatName } from '@/game/use-seat-name';
import {
  BoardPicker,
  GameBoard,
  GameHeader,
  LookPicker,
  SEGMENT,
  Scene,
  SeatPip,
  SetupLayout,
  play,
  saveLook,
  useSavedLook,
  useSettings,
} from '@/game';
import { useT } from '@/i18n';
import { cn } from '@/lib/utils';
import { Seo } from '@/share';
import { boardOfSlug } from '@/share/guides';
import { CTA, WRAP } from '@/share/site-chrome';

type Kind = 'human' | AiLevel;
const SEATS: Seat[] = [0, 1, 2, 3];
const KINDS: Kind[] = ['human', 'easy', 'medium', 'hard'];
/** Time an AI move stays on screen before the next one, so moves are readable. */
const AI_DELAY_MS = 700;

type Mode = 'classic' | 'chief';
/** Seconds a person has for each move; 0 is no clock. */
const CLOCKS = [0, 10, 20] as const;
type Clock = (typeof CLOCKS)[number];

interface Setup {
  board: BoardId;
  kinds: Record<Seat, Kind>;
  mode: Mode;
  clock: Clock;
}

/** You sit south (seat 2, bottom) against medium AI by default. */
const DEFAULT_SETUP: Setup = {
  board: 'four',
  kinds: { 0: 'medium', 1: 'medium', 2: 'human', 3: 'medium' },
  mode: 'classic',
  clock: 0,
};

/** Every seat of the board plays: the board sets the player count. */
const seatsOf = (s: Setup): Seat[] => BOARDS[s.board].seats;

type Choice = Move | 'end-chain';

function apply(s: GameState, choice: Choice): GameState {
  return choice === 'end-chain' ? endChain(s) : applyMove(s, choice);
}

/** One played step: the state before it, who played it and what they chose. */
export interface Step {
  before: GameState;
  seat: Seat;
  choice: Choice;
}

interface Game {
  state: GameState | null;
  past: Step[];
}

type Action =
  | { type: 'start'; state: GameState }
  | { type: 'setup' }
  | { type: 'play'; from: GameState; choice: Choice }
  | { type: 'undo'; to: number };

/** The game and its history. A move made for an old state (a slow AI after an undo) is dropped. */
function reduce(g: Game, a: Action): Game {
  switch (a.type) {
    case 'start':
      return { state: a.state, past: [] };
    case 'setup':
      return { state: null, past: [] };
    case 'play':
      if (g.state !== a.from) return g;
      return {
        state: apply(a.from, a.choice),
        past: [...g.past, { before: a.from, seat: a.from.turn, choice: a.choice }],
      };
    case 'undo': {
      const step = g.past[a.to];
      return step ? { state: step.before, past: g.past.slice(0, a.to) } : g;
    }
  }
}

export default function Page() {
  const t = useT('game');
  // A guide's "play now" link opens the setup on that game: /play?game=<slug>.
  const [setup, setSetup] = useState<Setup>(() => ({
    ...DEFAULT_SETUP,
    // No `location` in the build-time prerender. A `?game=` link renders fresh, not hydrated.
    board:
      (typeof location === 'undefined'
        ? null
        : boardOfSlug(new URLSearchParams(location.search).get('game') ?? '')) ?? 'four',
  }));
  const [{ state, past }, dispatch] = useReducer(reduce, { state: null, past: [] });
  const [paused, setPaused] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const bold = useSettings().highContrast;
  const num = useNum();
  const [hint, setHint] = useState<{ state: GameState; choice: Choice } | null>(null);
  const [thinking, setThinking] = useState<GameState | null>(null);
  const look = useSavedLook();

  const seats = seatsOf(setup);
  const humans = seats.filter((s) => setup.kinds[s] === 'human');
  const turnKind = state ? setup.kinds[state.turn] : 'human';
  const start = () => {
    setPaused(false);
    const chief = setup.mode === 'chief' && chiefAllowed(setup.board);
    dispatch({ type: 'start', state: createGame(seats, setup.board, { chief }) });
  };

  // The move clock: a person who runs out of time gets a medium AI move, as online.
  const clockMs = setup.clock * 1000;
  const [deadline, setDeadline] = useState<{ state: GameState; at: number } | null>(null);
  useEffect(() => {
    if (!state || !clockMs || paused || state.winner !== null || turnKind !== 'human') return;
    // A chain keeps the clock that was running.
    const at = deadline && state.chainFrom ? deadline.at : Date.now() + clockMs;
    setDeadline({ state, at });
    let live = true;
    const id = setTimeout(
      () =>
        void askAi(state, 'medium').then((choice) => {
          if (live) dispatch({ type: 'play', from: state, choice });
        }),
      Math.max(0, at - Date.now()),
    );
    return () => {
      live = false;
      clearTimeout(id);
    };
    // `deadline` is read only to carry a chain's clock over; it must not restart the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, clockMs, paused, turnKind]);
  const turnDeadline = deadline?.state === state && !paused ? deadline.at : null;

  // AI turns: think in the worker, then wait out the rest of the delay. Paused games wait.
  useEffect(() => {
    if (!state || paused || state.winner !== null || turnKind === 'human') return;
    let live = true;
    const started = Date.now();
    void askAi(state, turnKind).then((choice) => {
      const wait = Math.max(0, AI_DELAY_MS - (Date.now() - started));
      setTimeout(() => {
        if (live) dispatch({ type: 'play', from: state, choice });
      }, wait);
    });
    return () => {
      live = false;
    };
  }, [state, turnKind, paused]);

  /** Undo goes back to the last step a person played, taking back the AI replies after it. */
  const undoTo = past.findLastIndex((p) => setup.kinds[p.seat] === 'human');
  const canUndo = undoTo >= 0 && !paused;
  const humanTurn = !!state && state.winner === null && turnKind === 'human';
  const canHint = humanTurn && !paused && thinking !== state && hint?.state !== state;

  const undo = () => {
    if (!canUndo) return;
    play('click');
    dispatch({ type: 'undo', to: undoTo });
  };
  const askHint = () => {
    if (!state || !canHint) return;
    play('click');
    setThinking(state);
    void askAi(state, 'hard').then((choice) => {
      setThinking(null);
      setHint({ state, choice });
    });
  };
  const togglePause = () => {
    if (!state || state.winner !== null) return;
    play('click');
    setPaused((p) => !p);
  };

  // U undo, H hint, P pause: anywhere on the page, except while typing or in a dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [role="dialog"]')) return;
      const act = { u: undo, h: askHint, p: togglePause }[e.key.toLowerCase()];
      if (act) {
        e.preventDefault();
        act();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const solo = humans.length === 1 ? humans[0]! : null;
  // Pass-and-play: whoever's turn it is moves; the board keeps south at the bottom.
  const mySeat =
    solo ?? (state && state.winner === null && turnKind === 'human' ? state.turn : null);

  const seatInfo: SeatInfo[] = SEATS.map((seat) => {
    const kind = setup.kinds[seat];
    const inGame = seats.includes(seat);
    return {
      seat,
      kind: !inGame ? 'empty' : kind === 'human' ? 'human' : 'ai',
      name: seat === solo ? t('you') : '',
      connected: true,
      level: kind === 'human' ? null : kind,
    };
  });

  return (
    <Scene look={look}>
      <Seo path="/play" title={t('seo.title')} description={t('seo.description')} />
      <GameHeader help={state ? (state.board ?? 'four') : undefined} />

      <main className="flex flex-1 flex-col items-center justify-center pb-4">
        {state ? (
          <div className="w-full">
            <div className="relative w-full">
              <GameBoard
                state={state}
                mySeat={mySeat}
                paused={paused}
                bottomSeat={solo}
                seats={seatInfo}
                turnDeadline={turnDeadline}
                turnMs={clockMs || undefined}
                hint={hint}
                onMove={(choice) => dispatch({ type: 'play', from: state, choice })}
                onEndChain={() => dispatch({ type: 'play', from: state, choice: 'end-chain' })}
              />
              <AnimatePresence>
                {paused && (
                  <PauseCard
                    onResume={togglePause}
                    onRestart={start}
                    onSetup={() => dispatch({ type: 'setup' })}
                  />
                )}
                {state.winner !== null && (
                  <EndCard
                    state={state}
                    seatInfo={seatInfo}
                    solo={solo}
                    onRematch={start}
                    onSetup={() => dispatch({ type: 'setup' })}
                  />
                )}
              </AnimatePresence>
            </div>
            {/* One solid chalk dock, so the buttons read the same on every court and scene. */}
            <div
              role="toolbar"
              aria-label={t('control.bar')}
              className={cn(
                'mx-auto mt-2 grid w-[calc(100%-2rem)] max-w-xl grid-cols-4 gap-1 rounded-clay bg-card p-1.5 text-charcoal shadow-clay 3xl:max-w-2xl',
                bold && 'ring-2 ring-charcoal',
              )}
            >
              <ControlButton
                icon={<Undo2 />}
                label={t('control.undo')}
                shortcut="U"
                disabled={!canUndo}
                onClick={undo}
              />
              <ControlButton
                icon={<Lightbulb />}
                label={thinking === state ? t('control.hinting') : t('control.hint')}
                shortcut="H"
                disabled={!canHint}
                onClick={askHint}
              />
              <ControlButton
                icon={paused ? <Resume /> : <Pause />}
                label={paused ? t('control.resume') : t('control.pause')}
                shortcut="P"
                pressed={paused}
                disabled={state.winner !== null}
                onClick={togglePause}
              />
              <ControlButton
                icon={<ListOrdered />}
                label={t('control.movesShort')}
                badge={num(past.length)}
                expanded={logOpen}
                controls="move-log"
                onClick={() => {
                  play('click');
                  setLogOpen((o) => !o);
                }}
              />
            </div>
            {logOpen && <MoveLog past={past} board={state.board} />}
          </div>
        ) : (
          <SetupCard look={look} setup={setup} onChange={setSetup} onStart={start} />
        )}
      </main>
    </Scene>
  );
}

function SetupCard({
  look,
  setup,
  onChange,
  onStart,
}: {
  look: Look;
  setup: Setup;
  onChange: (s: Setup) => void;
  onStart: () => void;
}) {
  const t = useT('game');
  const num = useNum();
  const seatName = useSeatName(setup.board);
  return (
    <section className={cn(WRAP, 'py-6 sm:py-10')}>
      <h1 className="font-display text-3xl font-extrabold leading-tight sm:text-4xl 3xl:text-5xl">
        {t('setup.title')}
      </h1>
      <p className="mt-2 max-w-prose text-base sm:text-lg">{t('setup.lead')}</p>

      <SetupLayout board={setup.board} look={look}>
        <BoardPicker value={setup.board} onChange={(board) => onChange({ ...setup, board })} />

        <h2 className="mt-6 font-display text-lg font-extrabold">{t('setup.seats')}</h2>
        <ul className="mt-2 flex flex-col gap-3">
          {seatsOf(setup).map((seat) => (
            <li key={seat} className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <span className="flex w-36 items-center gap-2 font-display font-extrabold">
                <SeatPip seat={seat} board={setup.board} />
                {seatName(seat)}
              </span>
              <div
                role="group"
                aria-label={t('setup.seatKind', { colour: seatName(seat) })}
                className="flex flex-1 gap-1 rounded-full bg-chalk/70 p-1"
              >
                {KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={setup.kinds[seat] === k}
                    onClick={() => {
                      play('click');
                      onChange({ ...setup, kinds: { ...setup.kinds, [seat]: k } });
                    }}
                    className={SEGMENT}
                  >
                    {t(k === 'human' ? 'kind.human' : `level.${k}`)}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>

        <h2 id="mode-label" className="mt-6 font-display text-lg font-extrabold">
          {t('setup.mode')}
        </h2>
        <div
          role="group"
          aria-labelledby="mode-label"
          className="mt-2 flex gap-1 rounded-full bg-chalk/70 p-1"
        >
          {(['classic', 'chief'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={setup.mode === m}
              disabled={m === 'chief' && !chiefAllowed(setup.board)}
              onClick={() => {
                play('click');
                onChange({ ...setup, mode: m });
              }}
              className={cn(SEGMENT, 'disabled:pointer-events-none disabled:opacity-50')}
            >
              {t(`mode.${m}`)}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm">
          {chiefAllowed(setup.board) ? t(`mode.${setup.mode}.hint`) : t('mode.chief.none')}
        </p>

        <h2 id="clock-label" className="mt-6 font-display text-lg font-extrabold">
          {t('setup.clock')}
        </h2>
        <div
          role="group"
          aria-labelledby="clock-label"
          className="mt-2 flex gap-1 rounded-full bg-chalk/70 p-1"
        >
          {CLOCKS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={setup.clock === c}
              onClick={() => {
                play('click');
                onChange({ ...setup, clock: c });
              }}
              className={SEGMENT}
            >
              {c === 0 ? t('clock.off') : t('clock.seconds', { n: num(c) })}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm">{t('clock.hint')}</p>

        <LookPicker value={look} onChange={saveLook} className="mt-6" />

        {/* Stays in reach at the bottom of the screen while the choices scroll. */}
        <div className="sticky bottom-3 z-10 mt-8">
          <Button onClick={onStart} className={cn(CTA, 'w-full shadow-clay-lift sm:w-auto')}>
            {t('setup.start')}
          </Button>
        </div>
      </SetupLayout>
    </section>
  );
}

/** A pill under the board: icon and word, with its key shortcut announced. */
/**
 * One button of the dock under the board: icon over a short word on phones, side by side from
 * `sm`. Disabled buttons only fade their ink (the chalk stays solid); on and open turn charcoal.
 */
function ControlButton({
  icon,
  label,
  shortcut,
  badge,
  disabled,
  pressed,
  expanded,
  controls,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  shortcut?: string;
  badge?: string;
  disabled?: boolean;
  pressed?: boolean;
  expanded?: boolean;
  controls?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-controls={controls}
      aria-keyshortcuts={shortcut}
      title={shortcut ? `${label} (${shortcut})` : label}
      className="relative flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 font-display text-xs leading-tight font-extrabold transition-[background-color,color,scale] duration-200 ease-clay hover:bg-clay/15 active:scale-95 disabled:pointer-events-none disabled:text-charcoal/45 aria-expanded:bg-charcoal aria-expanded:text-chalk aria-pressed:bg-charcoal aria-pressed:text-chalk sm:h-12 sm:flex-row sm:gap-2 sm:text-sm 3xl:h-14 3xl:text-base [&_svg]:size-5 [&_svg]:shrink-0"
    >
      {icon}
      <span className="max-w-full truncate">
        {label}
        {badge !== undefined && (
          <span className="ml-1 rounded-full bg-clay-deep px-1.5 text-[0.7rem] text-chalk tabular-nums">
            {badge}
          </span>
        )}
      </span>
    </button>
  );
}

/** Over the board while paused: the AI waits and the board takes no moves. */
function PauseCard({
  onResume,
  onRestart,
  onSetup,
}: {
  onResume: () => void;
  onRestart: () => void;
  onSetup: () => void;
}) {
  const t = useT('game');
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="absolute inset-0 z-20 flex items-center justify-center bg-charcoal/50 p-4"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
        className="w-full max-w-sm rounded-clay bg-card p-6 shadow-clay-lift 3xl:max-w-md 3xl:p-8"
      >
        <h2 id="pause-title" className="font-display text-3xl font-extrabold">
          {t('pause.title')}
        </h2>
        <p className="mt-1">{t('pause.lead')}</p>
        <div className="mt-6 flex flex-col gap-2">
          <Button autoFocus onClick={onResume} className={CTA}>
            {t('control.resume')}
          </Button>
          <Button variant="outline" onClick={onRestart} className={cn(CTA, 'bg-chalk shadow-none')}>
            {t('pause.restart')}
          </Button>
          <Button variant="outline" onClick={onSetup} className={cn(CTA, 'bg-chalk shadow-none')}>
            {t('end.setup')}
          </Button>
          <Button asChild variant="ghost" className={cn(CTA, 'shadow-none')}>
            <Link to="/">{t('end.home')}</Link>
          </Button>
        </div>
      </section>
    </motion.div>
  );
}

/** Every step of the game so far, newest first, in a panel that opens under the controls. */
function MoveLog({ past, board }: { past: Step[]; board: BoardId | undefined }) {
  const t = useT('game');
  const num = useNum();
  const seatName = useSeatName(board);
  const place = usePlace();
  const b = BOARDS[board ?? 'four'];
  return (
    <ol
      id="move-log"
      aria-label={t('control.movesTitle')}
      className="mx-auto mt-2 max-h-56 w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-clay bg-card p-3 text-sm text-charcoal shadow-clay 3xl:max-w-2xl"
    >
      {past.length === 0 && <li>{t('log.empty')}</li>}
      {past
        .map((p, i) => ({ p, i }))
        .reverse()
        .map(({ p: { seat, choice }, i }) => {
          const took = choice !== 'end-chain' && jumpedPoint(choice, b) !== null;
          const what =
            choice === 'end-chain'
              ? t('log.endChain')
              : choice.from === HAND
                ? `+ ${place.short(choice.to)}`
                : `${place.short(choice.from)} ${took ? '×' : '→'} ${place.short(choice.to)}`;
          const said =
            choice === 'end-chain'
              ? t('log.endChain')
              : choice.from === HAND
                ? t('say.place', { name: seatName(seat), to: place.full(choice.to) })
                : t('say.move', {
                    name: seatName(seat),
                    from: place.full(choice.from),
                    to: place.full(choice.to),
                  }) + (took ? `. ${t('say.capture', { n: num(1) })}` : '');
          return (
            <li
              key={i}
              aria-label={`${num(i + 1)}. ${said}`}
              className="flex items-center gap-2 border-b border-charcoal/10 py-1 last:border-0"
            >
              <span className="w-8 text-right tabular-nums opacity-70">{num(i + 1)}</span>
              <SeatPip seat={seat} board={board} className="size-5" />
              <span className="font-display font-extrabold tabular-nums">{what}</span>
            </li>
          );
        })}
    </ol>
  );
}

function EndCard({
  state,
  seatInfo,
  solo,
  onRematch,
  onSetup,
}: {
  state: GameState;
  seatInfo: SeatInfo[];
  solo: Seat | null;
  onRematch: () => void;
  onSetup: () => void;
}) {
  const t = useT('game');
  const num = useNum();
  const counts = countPieces(state);
  const w = state.winner;
  const seatName = useSeatName(state.board);
  const name = (s: Seat) => seatInfo[s]?.name || seatName(s);
  const title =
    w === 'draw' || w === null
      ? t('end.draw')
      : solo !== null
        ? w === solo
          ? t('end.youWin')
          : t('end.youLose', { name: name(w) })
        : t('end.wins', { name: name(w) });
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ delay: 0.8, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="absolute inset-0 flex items-center justify-center bg-charcoal/40 p-4"
    >
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="end-title"
        initial={{ y: 16, scale: 0.96 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ delay: 0.8, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-sm rounded-clay bg-card p-6 shadow-clay-lift 3xl:max-w-md 3xl:p-8"
      >
        <h2 id="end-title" className="font-display text-3xl font-extrabold 3xl:text-4xl">
          {title}
        </h2>
        <ul className="mt-4 flex flex-col gap-2">
          {state.seats.map((s) => (
            <li key={s} className={cn('flex items-center gap-3', s === w && 'font-extrabold')}>
              <SeatPip seat={s} board={state.board} />
              <span className="flex-1 truncate font-display font-extrabold">{name(s)}</span>
              <span>
                {t(counts[s] === 1 ? 'badge.onePiece' : 'badge.pieces', { n: num(counts[s]) })}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-col gap-2">
          <Button autoFocus onClick={onRematch} className={CTA}>
            {t('end.rematch')}
          </Button>
          <Button variant="outline" onClick={onSetup} className={cn(CTA, 'bg-chalk shadow-none')}>
            {t('end.setup')}
          </Button>
          <Button asChild variant="ghost" className={cn(CTA, 'shadow-none')}>
            <Link to="/">{t('end.home')}</Link>
          </Button>
        </div>
      </motion.section>
    </motion.div>
  );
}
