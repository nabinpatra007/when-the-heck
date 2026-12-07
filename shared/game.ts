import { z } from 'zod';
import { topics, type Topic } from './topics';
const name = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(
    /^[\p{L}\p{M}\p{N} ._'-]+$/u,
    'Use letters, numbers, spaces or simple punctuation.',
  );
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z2-9]{6}$/);
const pack = z.enum(['india', 'world']).default('world');
const topic = z.enum(topics).default('random');
export type Pack = z.output<typeof pack>;
export const schemas = {
  create_room: z
    .object({
      name,
      pack,
      topic,
      secondChance: z.boolean().default(false),
      daily: z.boolean().default(false),
      solo: z.boolean().default(false),
    })
    .strict(),
  join_room: z.object({ name, code }).strict(),
  find_match: z.object({ name, pack, topic }).strict(),
  reconnect_player: z.object({ code, token: z.string().length(48) }).strict(),
  submit_answer: z
    .object({
      round: z.number().int().min(1).max(5),
      ids: z
        .array(z.string().uuid())
        .length(4)
        .refine((v) => new Set(v).size === 4),
    })
    .strict(),
  keep_answer: z.object({ round: z.number().int().min(1).max(5) }).strict(),
  save_result: z.object({}).strict(),
  return_to_lobby: z.object({}).strict(),
  player_ready: z.object({}).strict(),
  request_rematch: z.object({}).strict(),
  leave_room: z.object({}).strict(),
  cancel_matchmaking: z.object({}).strict(),
};
export type Commands = {
  [K in keyof typeof schemas]: (data: z.input<(typeof schemas)[K]>) => void;
};
export type Card = { id: string; title: string };
export type EventRecord = Card & {
  year: number;
  date?: string | null;
  category: string;
  familiarity: number;
  difficulty: string;
  region: string;
  fact: string;
  sourceUrl: string;
  verificationStatus: string;
};
export type Person = {
  id: string;
  name: string;
  online: boolean;
  ready: boolean;
  score: number;
  locked: boolean;
};
export type Result = {
  speedRating?: number;
  speedBonus?: number;
  id: string;
  points: number;
  correct: boolean;
  time: number | null;
  order: string[];
};
export type RoundResult = {
  round: number;
  cards: (Card & { year: number; initialPosition: number })[];
  fact: string;
  source: string;
  reportRef?: string;
  handAccuracy?: { percent: number; plays: number };
  results: Result[];
};
export type Snapshot = {
  solo: boolean;
  pack: Pack;
  topic: Topic;
  phase: 'lobby' | 'countdown' | 'playing' | 'results' | 'final';
  code: string;
  you: string;
  players: Person[];
  round: number;
  now: number;
  deadline: number;
  start: number;
  cards: Card[];
  history: RoundResult[];
  winner: string | null;
  forfeit: boolean;
  years: number[]; // Candidate years in ascending order, independent of the shuffled cards.
  retryAvailable?: boolean;
  previousBest?: number;
  resultId?: string;
  dailyNumber?: number;
  practiceRival?: boolean;
  canSave?: boolean;
  ownOrder: string[];
  ownCorrect: boolean | null;
  ownMatched: number | null;
};
export type Notices =
  | 'room_updated'
  | 'player_joined'
  | 'match_found'
  | 'countdown_started'
  | 'round_started'
  | 'opponent_submitted'
  | 'submission_accepted'
  | 'round_ended'
  | 'scores_updated'
  | 'match_ended'
  | 'player_disconnected';
export type ServerEvents = Record<Notices, (s: Snapshot) => void> & {
  room_created: (v: { code: string; token: string }) => void;
  result_saved: () => void;
  queued: () => void;
  game_error: (v: { message: string; expired?: boolean }) => void;
};
