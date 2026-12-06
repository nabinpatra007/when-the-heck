import type { Pack } from './game';
import type { Topic } from './topics';

export type AccountProgress = {
  username: string;
  soloRuns: number;
  duels: number;
  wins: number;
  currentStreak: number;
  longestStreak: number;
  bests: { pack: Pack; topic: Topic; score: number }[];
};

export type AccountStatus = {
  available: boolean;
  account: AccountProgress | null;
};

export type Ranking = {
  rank: number;
  username: string;
  score: number;
  ms: number | null;
};
export type Leaderboard = { top: Ranking[]; own: Ranking | null };
