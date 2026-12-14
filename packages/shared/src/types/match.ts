export const GROUP_WAIT = 30;
export const ROUND_BREAK = 8;
export const WORDLE_SECONDS = 120;
export const SKETCH_SECONDS = 80;

export type Standing = {
  sessionId: string;
  username: string;
  roundScore: number;
  totalScore: number;
  detail: string;
  streak: number;
};

export type TeamScore = {
  total: number;
  gained: number;
  solved: number;
  streak: number;
};

export type Recap = {
  team?: TeamScore;
  interrupted?: boolean;
  word: string;
  standings: Standing[];
  nextRoundIn: number;
  nextDrawer?: string;
};

export function rankByTotal(rows: Standing[]) {
  const ordered = [...rows].sort((a, b) => b.totalScore - a.totalScore);
  return ordered.map((row) => ({
    ...row,
    rank: ordered.findIndex((other) => other.totalScore === row.totalScore) + 1,
    tied: ordered.some(
      (other) => other !== row && other.totalScore === row.totalScore,
    ),
  }));
}
