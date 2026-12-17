import { describe, expect, it } from 'vitest';
import {
  applyHintToBoard,
  calculateScore,
  createBoardFromLevel,
  evaluateCircuit,
  getTileOpenings,
  GRID_SIZE,
  interactWithTile,
  minClicksToMatch,
} from './circuit';
import { LEVELS } from './levels';
import {
  createDefaultSaveData,
  getBestTotalScore,
  loadSaveData,
  persistSaveData,
  recordLevelCompletion,
  resetProgressData,
} from './storage';
import type { TileState } from './types';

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

describe('GRIDBREAK — Core Circuit Mechanics', () => {
  it('computes openings accurately for every tile type and rotation', () => {
    expect(getTileOpenings({ type: 'empty', rotation: 0 })).toEqual([]);
    expect(getTileOpenings({ type: 'obstacle', rotation: 0 })).toEqual([]);

    expect(getTileOpenings({ type: 'straight', rotation: 0 })).toEqual(['N', 'S']);
    expect(getTileOpenings({ type: 'straight', rotation: 90 })).toEqual(['E', 'W']);
    expect(getTileOpenings({ type: 'straight', rotation: 180 })).toEqual(['N', 'S']);
    expect(getTileOpenings({ type: 'straight', rotation: 270 })).toEqual(['E', 'W']);

    expect(getTileOpenings({ type: 'corner', rotation: 0 })).toEqual(['N', 'E']);
    expect(getTileOpenings({ type: 'corner', rotation: 90 })).toEqual(['E', 'S']);
    expect(getTileOpenings({ type: 'corner', rotation: 180 })).toEqual(['S', 'W']);
    expect(getTileOpenings({ type: 'corner', rotation: 270 })).toEqual(['W', 'N']);

    expect(getTileOpenings({ type: 'source', rotation: 0 })).toEqual(['N']);
    expect(getTileOpenings({ type: 'source', rotation: 90 })).toEqual(['E']);
    expect(getTileOpenings({ type: 'destination', rotation: 270 })).toEqual(['W']);

    expect(getTileOpenings({ type: 'switch', rotation: 90, isOn: false })).toEqual([]);
    expect(getTileOpenings({ type: 'switch', rotation: 90, isOn: true })).toEqual(['E', 'W']);
    expect(getTileOpenings({ type: 'switch', rotation: 0, isOn: true })).toEqual(['N', 'S']);
  });

  it('rotates straight/corner tiles 90 degrees clockwise and toggles switches; ignores non-interactive tiles', () => {
    const board: TileState[][] = [
      [
        { row: 0, col: 0, type: 'source', rotation: 90, visualRotation: 90 },
        { row: 0, col: 1, type: 'corner', rotation: 270, visualRotation: 270 },
        { row: 0, col: 2, type: 'switch', rotation: 90, visualRotation: 90, isOn: false },
        { row: 0, col: 3, type: 'obstacle', rotation: 0, visualRotation: 0 },
      ],
    ];

    const resSource = interactWithTile(board, 0, 0);
    expect(resSource.changed).toBe(false);

    const resObstacle = interactWithTile(board, 0, 3);
    expect(resObstacle.changed).toBe(false);

    const resCorner = interactWithTile(board, 0, 1);
    expect(resCorner.changed).toBe(true);
    expect(resCorner.action).toBe('rotate');
    expect(resCorner.board[0][1].rotation).toBe(0);
    expect(resCorner.board[0][1].visualRotation).toBe(360);

    const resSwitchOn = interactWithTile(resCorner.board, 0, 2);
    expect(resSwitchOn.changed).toBe(true);
    expect(resSwitchOn.action).toBe('toggle');
    expect(resSwitchOn.board[0][2].isOn).toBe(true);

    const resSwitchOff = interactWithTile(resSwitchOn.board, 0, 2);
    expect(resSwitchOff.board[0][2].isOn).toBe(false);
  });

  it('rejects mismatched wire openings, obstacles, empty tiles, and OFF switches', () => {
    const makeRow = (middle: TileState): TileState[][] => [
      [
        { row: 0, col: 0, type: 'source', rotation: 90, visualRotation: 90 },
        middle,
        { row: 0, col: 2, type: 'destination', rotation: 270, visualRotation: 270 },
      ],
    ];

    // Perpendicular straight wire cannot conduct E-W
    expect(
      evaluateCircuit(
        makeRow({ row: 0, col: 1, type: 'straight', rotation: 0, visualRotation: 0 })
      ).isWon
    ).toBe(false);

    // Obstacle blocks electricity
    expect(
      evaluateCircuit(
        makeRow({ row: 0, col: 1, type: 'obstacle', rotation: 0, visualRotation: 0 })
      ).isWon
    ).toBe(false);

    // Empty tile blocks electricity
    expect(
      evaluateCircuit(
        makeRow({ row: 0, col: 1, type: 'empty', rotation: 0, visualRotation: 0 })
      ).isWon
    ).toBe(false);

    // OFF switch blocks electricity, ON switch conducts
    const offSwitchBoard = makeRow({
      row: 0,
      col: 1,
      type: 'switch',
      rotation: 90,
      visualRotation: 90,
      isOn: false,
    });
    expect(evaluateCircuit(offSwitchBoard).isWon).toBe(false);

    const onSwitchBoard = interactWithTile(offSwitchBoard, 0, 1).board;
    expect(evaluateCircuit(onSwitchBoard).isWon).toBe(true);

    // Aligned horizontal straight wire conducts and wins
    const winResult = evaluateCircuit(
      makeRow({ row: 0, col: 1, type: 'straight', rotation: 90, visualRotation: 90 })
    );
    expect(winResult.isWon).toBe(true);
    expect(winResult.winningPath).toEqual(['0,0', '0,1', '0,2']);
  });
});

describe('GRIDBREAK — All 30 Handcrafted Levels Verification', () => {
  it('contains exactly 30 unique 7x7 levels with distinct layouts', () => {
    expect(LEVELS).toHaveLength(30);
    const ids = LEVELS.map((l) => l.id);
    expect(ids).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));

    const layouts = new Set<string>();
    for (const level of LEVELS) {
      expect(level.initialGrid).toHaveLength(GRID_SIZE);
      for (const row of level.initialGrid) {
        expect(row).toHaveLength(GRID_SIZE);
      }
      layouts.add(JSON.stringify(level.initialGrid));
    }
    expect(layouts.size).toBe(30);
  });

  for (const level of LEVELS) {
    it(`Level ${level.id} (${level.name}) has 1 source, >=1 destination, starts unsolved, and solves cleanly via player clicks & hints`, () => {
      const board = createBoardFromLevel(level);

      // Verify exactly 1 source and at least 1 destination
      let sourceCount = 0;
      let destCount = 0;
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          if (board[r][c].type === 'source') sourceCount++;
          if (board[r][c].type === 'destination') destCount++;
        }
      }
      expect(sourceCount).toBe(1);
      expect(destCount).toBeGreaterThanOrEqual(1);

      // Initial state must NOT already be solved
      const initialEval = evaluateCircuit(board);
      expect(initialEval.isWon).toBe(false);

      // Solving strictly via player interactions matching solutionPath must win in exactly parMoves
      let playBoard = createBoardFromLevel(level);
      let clicksUsed = 0;
      for (const step of level.solutionPath) {
        const currentTile = playBoard[step.row][step.col];
        const needed = minClicksToMatch(currentTile, step);
        for (let i = 0; i < needed; i++) {
          const next = interactWithTile(playBoard, step.row, step.col);
          expect(next.changed).toBe(true);
          playBoard = next.board;
          clicksUsed++;
        }
      }

      expect(clicksUsed).toBe(level.parMoves);
      expect(level.parMoves).toBeGreaterThan(0);
      expect(level.maxMoves).toBeGreaterThan(level.parMoves);

      const solvedEval = evaluateCircuit(playBoard);
      expect(solvedEval.isWon).toBe(true);
      expect(solvedEval.winningPath.length).toBeGreaterThanOrEqual(3);

      // Restarting resets back to unsolved initial board
      const restarted = createBoardFromLevel(level);
      expect(evaluateCircuit(restarted).isWon).toBe(false);

      // Repeatedly applying hints from initial state must always reach a valid win
      let hintBoard = createBoardFromLevel(level);
      let safety = 0;
      while (!evaluateCircuit(hintBoard).isWon && safety < 40) {
        const res = applyHintToBoard(hintBoard, level);
        expect(res.hintedTile).not.toBeNull();
        hintBoard = res.board;
        safety++;
      }
      expect(evaluateCircuit(hintBoard).isWon).toBe(true);
    });
  }
});

describe('GRIDBREAK — Scoring & LocalStorage Persistence', () => {
  it('rewards fewer moves, faster completion, and zero hints with 3 stars', () => {
    const lvl = LEVELS[0];
    const optimal = calculateScore(lvl, lvl.parMoves, lvl.parTime - 2, 0);
    const slowerMoreMoves = calculateScore(lvl, lvl.parMoves + 5, lvl.parTime + 30, 0);
    const withHints = calculateScore(lvl, lvl.parMoves, lvl.parTime, 2);

    expect(optimal.stars).toBe(3);
    expect(optimal.totalScore).toBeGreaterThan(slowerMoreMoves.totalScore);
    expect(optimal.totalScore).toBeGreaterThan(withHints.totalScore);
    expect(withHints.stars).toBeLessThan(3);

    const barelyWon = calculateScore(lvl, lvl.maxMoves, lvl.timeLimit - 1, 3);
    expect(barelyWon.stars).toBe(1);
    expect(barelyWon.totalScore).toBeGreaterThanOrEqual(250);
  });

  it('persists unlocked levels, best scores, stars, settings, and resets progress cleanly', () => {
    const mem = createMemoryStorage();
    let save = loadSaveData(mem);
    expect(save.unlockedLevels).toEqual([1]);
    expect(getBestTotalScore(save)).toBe(0);

    save = recordLevelCompletion(save, 1, 1850, 3, 7, 18);
    save = {
      ...save,
      settings: { soundEnabled: false, musicEnabled: true, animationsEnabled: false },
    };
    persistSaveData(save, mem);

    const reloaded = loadSaveData(mem);
    expect(reloaded.unlockedLevels).toEqual([1, 2]);
    expect(reloaded.levels[1].completed).toBe(true);
    expect(reloaded.levels[1].stars).toBe(3);
    expect(reloaded.levels[1].bestScore).toBe(1850);
    expect(reloaded.settings.soundEnabled).toBe(false);
    expect(reloaded.settings.musicEnabled).toBe(true);
    expect(reloaded.settings.animationsEnabled).toBe(false);

    // Completing again with a lower score should keep best score & stars
    const secondRun = recordLevelCompletion(reloaded, 1, 1200, 1, 12, 50);
    expect(secondRun.levels[1].bestScore).toBe(1850);
    expect(secondRun.levels[1].stars).toBe(3);
    expect(getBestTotalScore(secondRun)).toBe(1850);

    // Reset progress clears levels/unlocks while preserving settings
    const reset = resetProgressData(secondRun);
    expect(reset.unlockedLevels).toEqual([1]);
    expect(reset.levels).toEqual({});
    expect(reset.settings).toEqual(secondRun.settings);
    expect(createDefaultSaveData().unlockedLevels).toEqual([1]);
  });
});
