import { describe, expect, it } from 'vitest';
import {
  createBoardFromLevel,
  evaluateCircuit,
  interactWithTile,
  minClicksToMatch,
} from './circuit';
import {
  addUtcDays,
  computeDailyStats,
  daysBetweenUtcKeys,
  formatCountdown,
  generateDailyPuzzle,
  getDailyChallengeNumber,
  getMsUntilNextDailyUtc,
  getUtcDateKey,
  isValidUtcDateKey,
  recordOfficialDailyAttempt,
  validateDailyPuzzle,
} from './daily';
import {
  createDefaultSaveData,
  CURRENT_SCHEMA_VERSION,
  getTotalStars,
  loadSaveData,
  persistSaveData,
  recordDailyChallengeResult,
  recordLevelCompletion,
  resetProgressData,
  STORAGE_KEY,
} from './storage';
import type { DailyPuzzleConfig } from './types';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('Phase 07 — UTC Date Boundaries & Timezone Consistency', () => {
  it('computes consistent UTC date keys, challenge numbers, leap-year steps, and countdowns', () => {
    // Same UTC instant always yields same date key regardless of user timezone
    const instantA = new Date('2026-12-16T23:59:59.000Z');
    const instantB = new Date('2026-12-16T00:00:01.000Z');
    const nextDay = new Date('2026-12-17T00:00:00.000Z');

    expect(getUtcDateKey(instantA)).toBe('2026-12-16');
    expect(getUtcDateKey(instantB)).toBe('2026-12-16');
    expect(getUtcDateKey(nextDay)).toBe('2026-12-17');

    expect(getDailyChallengeNumber('2026-01-01')).toBe(1);
    expect(getDailyChallengeNumber('2026-01-02')).toBe(2);
    expect(getDailyChallengeNumber('2026-12-16')).toBe(350);

    // Year & leap-year boundaries
    expect(addUtcDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addUtcDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addUtcDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(daysBetweenUtcKeys('2026-12-31', '2027-01-01')).toBe(1);

    expect(isValidUtcDateKey('2028-02-29')).toBe(true);
    expect(isValidUtcDateKey('2026-02-29')).toBe(false);
    expect(isValidUtcDateKey('invalid')).toBe(false);

    // Countdown to UTC midnight
    const msLeft = getMsUntilNextDailyUtc(new Date('2026-12-16T22:30:15.000Z'));
    expect(formatCountdown(msLeft)).toBe('01:29:45');
  });
});

describe('Phase 07 — Deterministic Daily Puzzle Generation & Engine Solvability', () => {
  it('generates identical puzzles for the same UTC date and distinct puzzles for different dates', () => {
    const p1 = generateDailyPuzzle('2026-12-16');
    const p2 = generateDailyPuzzle('2026-12-16');
    const pNext = generateDailyPuzzle('2026-12-17');

    expect(JSON.stringify(p1)).toBe(JSON.stringify(p2));
    expect(p1.challengeNumber).toBe(350);
    expect(pNext.challengeNumber).toBe(351);
    expect(JSON.stringify(p1.initialGrid)).not.toBe(JSON.stringify(pNext.initialGrid));
  });

  it('generates valid, unsolved, stable, click-solvable puzzles across 60 consecutive dates covering all 5 archetypes', () => {
    const seenArchetypes = new Set<string>();
    let cursor = '2026-11-15';

    for (let i = 0; i < 60; i++) {
      const puzzle = generateDailyPuzzle(cursor);
      seenArchetypes.add(puzzle.archetype);

      // Must pass validator
      expect(validateDailyPuzzle(puzzle)).toBe(true);

      // Verify click-by-click player interaction actually solves the puzzle in exact parMoves
      let board = createBoardFromLevel(puzzle);
      expect(evaluateCircuit(board).isWon).toBe(false);

      let clicks = 0;
      for (const step of puzzle.solutionPath) {
        const needed = minClicksToMatch(board[step.row][step.col], step);
        for (let k = 0; k < needed; k++) {
          const next = interactWithTile(board, step.row, step.col);
          expect(next.changed).toBe(true);
          board = next.board;
          clicks++;
        }
      }

      expect(clicks).toBe(puzzle.parMoves);
      const solvedEval = evaluateCircuit(board);
      expect(solvedEval.circuitStatus).toBe('stable');
      expect(solvedEval.faultyTiles.size).toBe(0);
      expect(solvedEval.isWon).toBe(true);

      cursor = addUtcDays(cursor, 1);
    }

    expect(seenArchetypes).toEqual(
      new Set([
        'conduit_relay',
        'synaptic_inversion',
        'dual_bifurcation',
        'quantum_portal',
        'logic_convergence',
      ])
    );
  });

  it('rejects invalid boards (already solved, unpaired teleporter, unsolvable) via validateDailyPuzzle', () => {
    const valid = generateDailyPuzzle('2026-12-16');
    expect(validateDailyPuzzle(valid)).toBe(true);

    // 1. Reject unpaired teleporter
    const badPortal: DailyPuzzleConfig = structuredClone(valid);
    badPortal.initialGrid[0][0] = {
      type: 'teleporter',
      rotation: 0,
      properties: { pairId: 'Z' },
    };
    expect(validateDailyPuzzle(badPortal)).toBe(false);

    // 2. Reject already-solved initial board
    const preSolved: DailyPuzzleConfig = structuredClone(valid);
    for (const step of preSolved.solutionPath) {
      const cell = preSolved.initialGrid[step.row][step.col];
      cell.rotation = step.rotation;
      if (cell.type === 'switch') cell.isOn = Boolean(step.isOn);
    }
    expect(validateDailyPuzzle(preSolved)).toBe(false);

    // 3. Reject board with missing destination
    const noDest: DailyPuzzleConfig = structuredClone(valid);
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        if (noDest.initialGrid[r][c].type === 'destination') {
          noDest.initialGrid[r][c] = { type: 'obstacle', rotation: 0 };
        }
      }
    }
    expect(validateDailyPuzzle(noDest)).toBe(false);
  });
});

describe('Phase 07 — Daily Streaks, Statistics, Official vs. Practice & Persistence', () => {
  it('computes streaks, best moves/time, and averages accurately across active and broken streaks', () => {
    let daily = { records: {} };

    // Older 4-day streak (Dec 5, 6, 7, 8)
    for (const [dateKey, moves, time, stars, score] of [
      ['2026-12-05', 18, 45, 3, 2100],
      ['2026-12-06', 20, 52, 2, 1800],
      ['2026-12-07', 15, 38, 3, 2200],
      ['2026-12-08', 19, 44, 3, 2050],
    ] as const) {
      daily = recordOfficialDailyAttempt(daily, {
        dateKey,
        challengeNumber: getDailyChallengeNumber(dateKey),
        completed: true,
        stars,
        score,
        moves,
        elapsedSeconds: time,
        hintsUsed: 0,
      }).daily;
    }

    // Failed official attempt on Dec 10 (must NOT count as completed or extend streak)
    daily = recordOfficialDailyAttempt(daily, {
      dateKey: '2026-12-10',
      challengeNumber: getDailyChallengeNumber('2026-12-10'),
      completed: false,
      stars: 0,
      score: 0,
      moves: 30,
      elapsedSeconds: 120,
      hintsUsed: 2,
    }).daily;

    // Current 2-day streak (Dec 14, Dec 15) — checked on Dec 16 (yesterday keeps streak alive!)
    for (const [dateKey, moves, time, stars, score] of [
      ['2026-12-14', 16, 40, 3, 2150],
      ['2026-12-15', 14, 35, 3, 2300],
    ] as const) {
      daily = recordOfficialDailyAttempt(daily, {
        dateKey,
        challengeNumber: getDailyChallengeNumber(dateKey),
        completed: true,
        stars,
        score,
        moves,
        elapsedSeconds: time,
        hintsUsed: 0,
      }).daily;
    }

    const statsOnDec16 = computeDailyStats(daily, '2026-12-16');
    expect(statsOnDec16.completedCount).toBe(6);
    expect(statsOnDec16.attemptedCount).toBe(7);
    expect(statsOnDec16.currentStreak).toBe(2);
    expect(statsOnDec16.longestStreak).toBe(4);
    expect(statsOnDec16.bestMoves).toBe(14);
    expect(statsOnDec16.bestTime).toBe(35);
    expect(statsOnDec16.averageStars).toBeCloseTo(17 / 6, 2);
    expect(statsOnDec16.averageScore).toBe(Math.round(12600 / 6));

    // If checked on Dec 18 without playing Dec 16 or Dec 17 -> currentStreak drops to 0, longest stays 4
    const statsOnDec18 = computeDailyStats(daily, '2026-12-18');
    expect(statsOnDec18.currentStreak).toBe(0);
    expect(statsOnDec18.longestStreak).toBe(4);
  });

  it('locks one official attempt per day, protects official records from practice replays, persists across refresh, and leaves campaign untouched', () => {
    const mem = createMemoryStorage();
    let save = createDefaultSaveData();

    // Record campaign Level 1 completion first
    save = recordLevelCompletion(save, 1, 2100, 3, 5, 14);

    // Official Daily #350 attempt (2 stars, 20 moves)
    const first = recordDailyChallengeResult(save, {
      dateKey: '2026-12-16',
      challengeNumber: 350,
      completed: true,
      stars: 2,
      score: 1850,
      moves: 20,
      elapsedSeconds: 58,
      hintsUsed: 0,
    });
    expect(first.recorded).toBe(true);
    save = first.save;

    // Practice replay on same date with better score/stars MUST NOT overwrite official record!
    const replay = recordDailyChallengeResult(save, {
      dateKey: '2026-12-16',
      challengeNumber: 350,
      completed: true,
      stars: 3,
      score: 2400,
      moves: 12,
      elapsedSeconds: 25,
      hintsUsed: 0,
    });
    expect(replay.recorded).toBe(false);
    expect(replay.save.daily?.records['2026-12-16'].stars).toBe(2);
    expect(replay.save.daily?.records['2026-12-16'].score).toBe(1850);
    expect(replay.save.daily?.records['2026-12-16'].moves).toBe(20);

    // Campaign stars remain completely unaffected by Daily Challenge
    expect(getTotalStars(replay.save)).toBe(3);

    // Persist and reload (browser refresh simulation)
    persistSaveData(replay.save, mem);
    const reloaded = loadSaveData(mem);
    expect(reloaded.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(reloaded.daily?.records['2026-12-16']).toEqual({
      dateKey: '2026-12-16',
      challengeNumber: 350,
      completed: true,
      stars: 2,
      score: 1850,
      moves: 20,
      elapsedSeconds: 58,
      hintsUsed: 0,
    });
    expect(getTotalStars(reloaded)).toBe(3);

    // Legacy v4 save without `daily` field migrates cleanly to v5
    mem.setItem(
      STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 4,
        unlockedLevels: [1, 2],
        levels: { 1: { completed: true, stars: 3, bestScore: 2100, bestMoves: 5, bestTime: 14 } },
        settings: { soundEnabled: true, musicEnabled: false, animationsEnabled: true },
      })
    );
    const fromV4 = loadSaveData(mem);
    expect(fromV4.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(fromV4.daily).toEqual({ records: {} });
    expect(getTotalStars(fromV4)).toBe(3);

    // Reset progress clears daily records while keeping settings
    const wiped = resetProgressData(reloaded);
    expect(wiped.daily).toEqual({ records: {} });
    expect(wiped.settings).toEqual(reloaded.settings);
  });
});
