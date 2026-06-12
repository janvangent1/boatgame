export interface ScoreEntry {
  name: string;
  score: number;
  timeMs: number;
  boat: string;
  date: string;
}

/**
 * Storage abstraction so a server-backed leaderboard can be swapped in
 * later (milestone 2: multiplayer + shared scores).
 */
export interface LeaderboardStore {
  getTop(modeId: string, difficultyId: string): ScoreEntry[];
  /** returns the rank (0-based) of the new entry, or -1 if it didn't make top-10 */
  submit(modeId: string, difficultyId: string, entry: ScoreEntry): number;
}

const MAX_ENTRIES = 10;

export class LocalLeaderboard implements LeaderboardStore {
  private key(mode: string, diff: string) {
    return `bootspel/scores/${mode}/${diff}`;
  }

  getTop(modeId: string, difficultyId: string): ScoreEntry[] {
    try {
      const raw = localStorage.getItem(this.key(modeId, difficultyId));
      return raw ? (JSON.parse(raw) as ScoreEntry[]) : [];
    } catch {
      return [];
    }
  }

  /** would this score make the board? */
  qualifies(modeId: string, difficultyId: string, score: number): boolean {
    const top = this.getTop(modeId, difficultyId);
    return top.length < MAX_ENTRIES || score > top[top.length - 1].score;
  }

  submit(modeId: string, difficultyId: string, entry: ScoreEntry): number {
    const top = this.getTop(modeId, difficultyId);
    top.push(entry);
    top.sort((a, b) => b.score - a.score || a.timeMs - b.timeMs);
    const trimmed = top.slice(0, MAX_ENTRIES);
    try {
      localStorage.setItem(this.key(modeId, difficultyId), JSON.stringify(trimmed));
    } catch {
      // storage full/blocked — scores just won't persist
    }
    return trimmed.indexOf(entry);
  }
}
