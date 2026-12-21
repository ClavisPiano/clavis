import { State } from "ts-fsrs";

/** The ts-fsrs 6 card shape this module reads and writes (FSRS-6 model, no suspension status). */
export interface FsrsCard {
  cardId: string | number;
  dueAt: Date;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningStep: number;
  reps: number;
  lapses: number;
  state: 0 | 1 | 2 | 3;
  scheduleStatus: "new" | "learning" | "review";
  lastReviewAt: Date | null;
}

/** Plain JSON-serialisable FSRS card. All times are epoch milliseconds. */
export type CardPhase = "new" | "learning" | "review" | "relearning";

export interface CardState {
  due: number;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: CardPhase;
  lastReview?: number;
  learningSteps?: number;
}

const PHASE_TO_STATE = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning,
} as const satisfies Record<CardPhase, FsrsCard["state"]>;

const STATE_TO_PHASE: Record<FsrsCard["state"], CardPhase> = {
  [State.New]: "new",
  [State.Learning]: "learning",
  [State.Review]: "review",
  [State.Relearning]: "relearning",
};

const PHASE_TO_STATUS = {
  new: "new",
  learning: "learning",
  relearning: "learning",
  review: "review",
} as const satisfies Record<CardPhase, FsrsCard["scheduleStatus"]>;

/** The scheduler never reads the id (fuzzing is off), so any stable value will do. */
const CARD_ID = "clavis";

export function toFsrsCard(card: CardState): FsrsCard {
  return {
    cardId: CARD_ID,
    dueAt: new Date(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduledDays: card.scheduledDays,
    learningStep: card.learningSteps ?? 0,
    reps: card.reps,
    lapses: card.lapses,
    state: PHASE_TO_STATE[card.state],
    scheduleStatus: PHASE_TO_STATUS[card.state],
    lastReviewAt: card.lastReview === undefined ? null : new Date(card.lastReview),
  };
}

/**
 * ts-fsrs 6 dropped `elapsed_days`. It stays on `CardState` for stored data, so the caller supplies
 * it (the scheduler derives it as the whole days since the previous review, as ts-fsrs 5 did).
 */
export function fromFsrsCard(card: FsrsCard, elapsedDays = 0): CardState {
  const out: CardState = {
    due: card.dueAt.getTime(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays,
    scheduledDays: card.scheduledDays,
    reps: card.reps,
    lapses: card.lapses,
    state: STATE_TO_PHASE[card.state],
    learningSteps: card.learningStep,
  };
  if (card.lastReviewAt) out.lastReview = card.lastReviewAt.getTime();
  return out;
}
