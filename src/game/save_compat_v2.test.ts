// Save compatibility: data written by the v2.0.0 release must be read unchanged by this build.
// Fixtures in __fixtures__/v2.0.0 were produced by running v2.0.0's own storage, replay and forge
// functions (not hand-written): one campaign save with three completed levels, two stored replays,
// two Circuit Forge puzzles, and all three together. The storage keys are the v2.0.0 keys.
import { describe, expect, it } from 'vitest';

import campaignRaw from './__fixtures__/v2.0.0/campaign.json?raw';
import combinedRaw from './__fixtures__/v2.0.0/combined.json?raw';
import forgeRaw from './__fixtures__/v2.0.0/forge.json?raw';
import replaysRaw from './__fixtures__/v2.0.0/replays.json?raw';
import { CURRENT_SCHEMA_VERSION, STORAGE_KEY, loadSaveData, persistSaveData } from './storage';
import { REPLAY_STORAGE_KEY, loadReplays } from './replay';
import { FORGE_STORAGE_KEY, loadCustomPuzzles } from './forge';
import { ARCADE_STORAGE_KEY, TIME_ATTACK_SETS, loadArcadeSave, persistArcadeSave, recordEndlessRun, recordTimeAttackRun } from './arcadeModes';
const RAW: Record<string, string> = {
  campaign: campaignRaw,
  replays: replaysRaw,
  forge: forgeRaw,
  combined: combinedRaw,
};

function fixture(name: string): Record<string, string> {
  return JSON.parse(RAW[name]);
}

// Minimal Storage with the methods the loaders use.
function memoryStorage(initial: Record<string, string>): Storage {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as unknown as Storage;
}

describe('v2.0.0 campaign save', () => {
  it('uses the v2.0.0 storage key and schema version', () => {
    expect(STORAGE_KEY).toBe('gridbreak_save_v1');
    expect(CURRENT_SCHEMA_VERSION).toBe(5);
  });

  it('every v2.0.0 level record is read unchanged', () => {
    const raw = fixture('campaign');
    const v2 = JSON.parse(raw[STORAGE_KEY]);
    const data = loadSaveData(memoryStorage(raw));
    expect(Object.keys(data.levels).sort()).toEqual(Object.keys(v2.levels).sort());
    for (const [id, rec] of Object.entries<any>(v2.levels)) {
      expect(data.levels[Number(id)]).toEqual({
        completed: rec.completed,
        stars: rec.stars,
        bestScore: rec.bestScore,
        bestMoves: rec.bestMoves,
        bestTime: rec.bestTime,
      });
    }
    expect(data.settings.soundEnabled).toBe(v2.settings.soundEnabled);
    expect(data.lastPlayedLevel).toBe(v2.lastPlayedLevel);
    // Daily challenge record stored inside the campaign save.
    expect(data.daily?.records?.['2026-12-20']?.score).toBe(v2.daily.records['2026-12-20'].score);
    expect(data.daily?.records?.['2026-12-20']?.stars).toBe(v2.daily.records['2026-12-20'].stars);
    for (const id of v2.unlockedLevels) expect(data.unlockedLevels).toContain(id);
  });

  it('reading the save does not write to storage', () => {
    const raw = fixture('campaign');
    const storage = memoryStorage(raw);
    loadSaveData(storage);
    expect(storage.getItem(STORAGE_KEY)).toBe(raw[STORAGE_KEY]);
  });

  it('a save re-written by this build keeps every v2.0.0 field value', () => {
    const raw = fixture('campaign');
    const v2 = JSON.parse(raw[STORAGE_KEY]);
    const storage = memoryStorage({});
    persistSaveData(loadSaveData(memoryStorage(raw)), storage);
    const rewritten = JSON.parse(storage.getItem(STORAGE_KEY)!);
    expect(rewritten.levels).toEqual(JSON.parse(JSON.stringify(loadSaveData(memoryStorage(raw)).levels)));
    for (const id of Object.keys(v2.levels)) expect(rewritten.levels[id]).toEqual(v2.levels[id]);
    expect(rewritten.settings.soundEnabled).toBe(v2.settings.soundEnabled);
    expect(rewritten.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  });
});

describe('v2.0.0 replay library', () => {
  it('uses the v2.0.0 storage key', () => {
    expect(REPLAY_STORAGE_KEY).toBe('gridbreak_replays_v1');
  });

  it('every stored replay is read with its id, name, board and actions intact', () => {
    const raw = fixture('replays');
    const v2 = JSON.parse(raw[REPLAY_STORAGE_KEY]) as any[];
    const replays = loadReplays(memoryStorage(raw));
    expect(replays.map((r) => r.id)).toEqual(v2.map((r) => r.id));
    replays.forEach((r, i) => {
      expect(r.name).toBe(v2[i].name);
      expect(r.levelId).toBe(v2[i].levelId);
      expect(r.totalMoves).toBe(v2[i].totalMoves);
      expect(r.initialGrid).toEqual(v2[i].initialGrid);
      expect(r.actions.length).toBe(v2[i].actions.length);
    });
  });
});

describe('v2.0.0 Circuit Forge library', () => {
  it('uses the v2.0.0 storage key', () => {
    expect(FORGE_STORAGE_KEY).toBe('gridbreak_forge_v1');
  });

  it('every stored puzzle is read with its id, name and boards intact', () => {
    const raw = fixture('forge');
    const v2 = JSON.parse(raw[FORGE_STORAGE_KEY]) as any[];
    const puzzles = loadCustomPuzzles(memoryStorage(raw));
    expect(puzzles.map((p) => p.id)).toEqual(v2.map((p) => p.id));
    puzzles.forEach((p, i) => {
      expect(p.name).toBe(v2[i].name);
      expect(p.grid).toEqual(v2[i].grid);
      expect(p.solutionGrid).toEqual(v2[i].solutionGrid);
    });
  });
});

describe('v2.0.0 combined save data', () => {
  it('all three v2.0.0 keys are read together and reading writes nothing', () => {
    const raw = fixture('combined');
    const storage = memoryStorage(raw);
    expect(loadSaveData(storage).levels[1].stars).toBe(3);
    expect(loadReplays(storage).length).toBe(2);
    expect(loadCustomPuzzles(storage).length).toBe(2);
    for (const key of Object.keys(raw)) expect(storage.getItem(key)).toBe(raw[key]);
  });
});

// Endless and Time Attack records do not exist in v2.0.0. This build stores them under its own key.
// Writing them must leave every v2.0.0 value byte-identical and must not change how v2.0.0 data loads.

describe('new arcade records next to v2.0.0 data', () => {
  it('endless and time attack records are stored under the arcade key and leave v2.0.0 values unchanged', () => {
    const raw = fixture('combined');
    const storage = memoryStorage(raw);
    const before = loadSaveData(storage);

    let arcade = loadArcadeSave(storage);
    const endless = recordEndlessRun(
      arcade,
      { levelsCleared: 3, runScore: 4200, totalMoves: 40, totalTimeSeconds: 300, seed: 'compat-seed' },
      storage
    );
    persistArcadeSave(endless.data, storage);
    arcade = endless.data;
    const setId = TIME_ATTACK_SETS[0].id;
    const attack = recordTimeAttackRun(
      arcade,
      { setId, score: 900, elapsedSeconds: 75, totalMoves: 22, medal: 'GOLD' },
      storage
    );
    persistArcadeSave(attack.data, storage);

    expect(storage.getItem(ARCADE_STORAGE_KEY)).not.toBeNull();
    for (const key of Object.keys(raw)) expect(storage.getItem(key)).toBe(raw[key]);
    expect(loadSaveData(storage)).toEqual(before);
    expect(loadArcadeSave(storage).endless.bestScore).toBe(4200);
    expect(loadArcadeSave(storage).timeAttack[setId].bestMedal).toBe('GOLD');
  });
});
