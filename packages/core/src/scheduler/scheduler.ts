import {
  Rating as FsrsRating,
  dateChrono,
  defaultLearningSteps,
  defaultRelearningSteps,
  defineScheduler,
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerStatsMiddleware,
} from "ts-fsrs";
import { FSRS6Model, migrateFSRS6Parameters } from "ts-fsrs/models/fsrs-6";
import type { Rating } from "../learning/rating.js";
import { fromFsrsCard, toFsrsCard, type CardState } from "./card.js";

export const DEFAULT_REQUEST_RETENTION = 0.9;
export const DEFAULT_MAXIMUM_INTERVAL_DAYS = 365;

export interface SchedulerOptions {
  requestRetention?: number;
  maximumIntervalDays?: number;
  /**
   * Extra FSRS parameters. Per-learner optimised weights (`weights`) plug in here
   * once a learner has ~1000 reviews (spec 5.3); optimisation itself is out of
   * scope for now. Fuzzing is always off for determinism.
   */
  params?: { weights?: readonly number[] };
}

export interface Scheduler {
  newCard(now: number): CardState;
  review(card: CardState, rating: Rating, now: number): CardState;
  /** Probability of recall in 0..1. A new card has retrievability 0. */
  retrievability(card: CardState, now: number): number;
  isDue(card: CardState, now: number): boolean;
}

const GRADES = {
  again: FsrsRating.Again,
  hard: FsrsRating.Hard,
  good: FsrsRating.Good,
  easy: FsrsRating.Easy,
} as const satisfies Record<Rating, number>;

const DAY_MS = 86_400_000;

// The ts-fsrs 6 DefaultScheduler preset, pinned to the FSRS-6 model (its default is FSRS-7) and
// built synchronously: DefaultScheduler() is async only because it lazy-loads the model.
const definition = defineScheduler({ model: FSRS6Model, chrono: dateChrono }).use(
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerStatsMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
);

/**
 * Times are epoch milliseconds. ts-fsrs 6 rejects a Date at exactly epoch 0 as invalid, so `now`
 * and card times must be real timestamps (non-zero).
 */
export function createScheduler(opts: SchedulerOptions = {}): Scheduler {
  const engine = definition.create({
    config: {
      fractionalDays: false,
      weights: migrateFSRS6Parameters(
        opts.params?.weights ? Array.from(opts.params.weights) : undefined,
      ),
      enableShortTerm: true,
      numRelearningSteps: defaultRelearningSteps.length,
      desiredRetention: opts.requestRetention ?? DEFAULT_REQUEST_RETENTION,
      learningSteps: Array.from(defaultLearningSteps),
      relearningSteps: Array.from(defaultRelearningSteps),
      allowModelOverride: false,
      enableFuzz: false,
      maximumInterval: opts.maximumIntervalDays ?? DEFAULT_MAXIMUM_INTERVAL_DAYS,
    },
  });
  return {
    newCard: (now) => fromFsrsCard(engine.newCard({ now: new Date(now) })),
    review: (card, rating, now) => {
      const { card: next } = engine.review({
        card: toFsrsCard(card),
        grade: GRADES[rating],
        now: new Date(now),
      });
      const elapsed =
        card.lastReview === undefined
          ? 0
          : Math.max(0, Math.floor((now - card.lastReview) / DAY_MS));
      return fromFsrsCard(next, elapsed);
    },
    retrievability: (card, now) => {
      if (card.state === "new" || card.lastReview === undefined) return 0;
      const elapsedDays = engine.chrono.difference(new Date(card.lastReview), new Date(now));
      return Math.min(1, Math.max(0, engine.model.forgettingCurve(toFsrsCard(card), elapsedDays)));
    },
    isDue: (card, now) => card.due <= now,
  };
}
