export type Direction = 'N' | 'E' | 'S' | 'W';

export type Rotation = 0 | 90 | 180 | 270;

export type SignalState = 'off' | 'low' | 'high';

export type LegacyTileType =
  | 'empty'
  | 'straight'
  | 'corner'
  | 'source'
  | 'destination'
  | 'obstacle'
  | 'switch';

export type AdvancedTileType =
  | 'splitter'
  | 'inverter'
  | 'and_gate'
  | 'xor_gate'
  | 'diode'
  | 'teleporter'
  | 'capacitor';

export type TileType = LegacyTileType | AdvancedTileType;

export type SectorId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface SectorDefinition {
  id: SectorId;
  code: string;
  name: string;
  levelIds: number[];
}

export interface StarTargets {
  threeStarMoves: number;
  threeStarTime: number;
  twoStarMoves: number;
  twoStarTime: number;
}

export interface TilePortProfile {
  inputs: Direction[];
  outputs: Direction[];
  bidirectional: boolean;
}

export type TeleporterChannel = 'A' | 'B' | 'C' | 'D';

export interface TileProperties {
  /** Matching portal identifier for teleporter pairs */
  pairId?: TeleporterChannel | string;
  /** Number of discrete ticks a capacitor must receive HIGH before emitting HIGH (default 2) */
  chargeThreshold?: number;
  /** Splitter fanout variant: 't_junction' (1-in/2-out, default) or 'cross' (1-in/3-out) */
  splitterVariant?: 't_junction' | 'cross';
  /** Prevents rotation/interaction on fixed puzzle elements */
  locked?: boolean;
}

export interface TileBlueprint {
  type: TileType;
  rotation: Rotation;
  isOn?: boolean;
  properties?: TileProperties;
}

export interface TileState extends TileBlueprint {
  row: number;
  col: number;
  visualRotation: number;
}

export interface SolutionStep {
  row: number;
  col: number;
  rotation: Rotation;
  isOn?: boolean;
}

export interface LevelConfig {
  id: number;
  name: string;
  sectorId: SectorId;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'EXPERT';
  subtitle: string;
  introducedMechanics?: TileType[];
  requiredStars: number;
  parMoves: number;
  maxMoves: number;
  parTime: number;
  timeLimit: number;
  starTargets: StarTargets;
  initialGrid: TileBlueprint[][];
  solutionPath: SolutionStep[];
}

export type CircuitStatus = 'stable' | 'oscillation_fault' | 'invalid_topology';

export type TeleporterRole = 'idle' | 'entry' | 'exit' | 'bidirectional';

export interface CapacitorRuntimeState {
  charge: number;
  threshold: number;
  discharged: boolean;
}

export interface DirectedSignalEdge {
  fromKey: string;
  toKey: string;
  direction: Direction;
  signal: SignalState;
  blocked?: boolean;
  viaTeleporterPair?: string;
}

export interface TickSnapshot {
  tick: number;
  tileSignals: Record<string, SignalState>;
  capacitorCharges: Record<string, number>;
}

export interface SignalTraceData {
  edges: DirectedSignalEdge[];
  blockedPorts: Map<string, Set<Direction>>;
  gateInputs: Map<string, Partial<Record<Direction, SignalState>>>;
  teleporterRoles: Map<string, TeleporterRole>;
  tickHistory: TickSnapshot[];
}

export interface CircuitEvaluation {
  // Legacy / core fields (100% backward compatible with Phases 01–02)
  energized: Set<string>;
  energizedDepth: Map<string, number>;
  activeConnections: Map<string, Set<Direction>>;
  isWon: boolean;
  winningPath: string[];
  /**
   * Routes carrying an active HIGH AND-gate connection: both input routes of a gate whose output is
   * HIGH, and its output route. Derived from the evaluation, independent of whether the level is solved.
   */
  andActiveRoutes: Set<string>;

  // Phase 03B signal-processing engine fields
  tileSignals: Map<string, SignalState>;
  portInputs: Map<string, Partial<Record<Direction, SignalState>>>;
  portOutputs: Map<string, Partial<Record<Direction, SignalState>>>;
  capacitorCharges: Map<string, CapacitorRuntimeState>;
  tickCount: number;
  circuitStatus: CircuitStatus;
  faultyTiles: Set<string>;
  invalidReason: string | null;
  trace: SignalTraceData;
}

export interface ScoreBreakdown {
  baseScore: number;
  moveBonus: number;
  timeBonus: number;
  hintPenalty: number;
  totalScore: number;
  stars: 1 | 2 | 3;
}

export type GameStatus = 'playing' | 'paused' | 'won' | 'failed';

export type FailureReason = 'timeout' | 'moves' | null;

export type Screen =
  | 'loading'
  | 'menu'
  | 'levels'
  | 'daily'
  | 'forge'
  | 'replays'
  | 'endless'
  | 'timeAttack'
  | 'achievements'
  | 'statistics'
  | 'game'
  | 'howToPlay'
  | 'settings';

export type AchievementCategory =
  | 'campaign'
  | 'mechanics'
  | 'performance'
  | 'exploration';

export interface AchievementDefinition {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
  conditionLabel: string;
  target: number;
}

export interface AchievementRecord {
  id: string;
  progress: number;
  target: number;
  completed: boolean;
  unlockedAt: string | null;
}

export interface LifetimeMetrics {
  totalPlaytimeSeconds: number;
  totalMoves: number;
  totalHintsUsed: number;
  totalClears: number;
  currentNoRestartStreak: number;
  bestNoRestartStreak: number;
  solvedWithoutHints: number;
  solvedAtParMoves: number;
  solvedUnderParTime: number;
  usedSplitter: boolean;
  usedTeleporter: boolean;
  usedXor: boolean;
  usedCapacitor: boolean;
  maxAdvancedTypesInWin: number;
}

export interface ProfileSaveData {
  schemaVersion: number;
  achievements: Record<string, AchievementRecord>;
  metrics: LifetimeMetrics;
}

export interface PlayerStatisticsSnapshot {
  campaignCompletionPct: number;
  totalStars: number;
  maxStars: number;
  totalPlaytimeSeconds: number;
  totalMoves: number;
  campaignLevelsCompleted: number;
  totalCampaignLevels: number;
  totalClearsAllModes: number;
  averageMovesPerLevel: number;
  hintsUsed: number;
  dailyCurrentStreak: number;
  dailyLongestStreak: number;
  dailyCompletedCount: number;
  endlessHighestLevel: number;
  endlessBestScore: number;
  timeAttackMedals: number;
  customPuzzlesCreated: number;
  replaysRecorded: number;
  bestNoRestartStreak: number;
  achievementsUnlocked: number;
  achievementsTotal: number;
}

export type ReplayActionType = 'rotate' | 'toggle' | 'hint' | 'restart' | 'complete';

export interface ReplaySignalSummary {
  energizedCount: number;
  lowCount: number;
  tickCount: number;
  circuitStatus: CircuitStatus;
  isWon: boolean;
}

export interface ReplayAction {
  index: number;
  timestampMs: number;
  type: ReplayActionType;
  row?: number;
  col?: number;
  rotation?: Rotation;
  isOn?: boolean;
  signalSummary?: ReplaySignalSummary;
}

export interface ReplayRecord {
  id: string;
  name: string;
  createdAt: string;
  mode: GameMode;
  levelId: number;
  levelName: string;
  dateKey?: string;
  initialGrid: TileBlueprint[][];
  actions: ReplayAction[];
  totalMoves: number;
  elapsedSeconds: number;
  hintsUsed: number;
  stars: number;
  score: number;
}

export interface CustomPuzzleRecord {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  grid: TileBlueprint[][];
  solutionGrid: TileBlueprint[][];
  parMoves: number;
  maxMoves: number;
  timeLimit: number;
}

export type GameMode = 'campaign' | 'daily' | 'endless' | 'timeAttack';

export type EndlessDifficultyTier =
  | 'INITIATION'
  | 'SYNAPTIC'
  | 'BIFURCATION'
  | 'QUANTUM'
  | 'SINGULARITY';

export interface EndlessPuzzleConfig extends LevelConfig {
  runSeed: string;
  stageNumber: number;
  tier: EndlessDifficultyTier;
}

export interface EndlessPersonalBest {
  highestLevel: number;
  bestScore: number;
  bestTotalMoves: number | null;
  bestTotalTime: number | null;
  bestSeed: string | null;
  runsPlayed: number;
  totalLevelsCleared: number;
}

export type TimeAttackMedal = 'NONE' | 'BRONZE' | 'SILVER' | 'GOLD' | 'PLATINUM';

export interface TimeAttackSetDefinition {
  id: string;
  name: string;
  subtitle: string;
  difficulty: 'MEDIUM' | 'HARD' | 'EXPERT';
  puzzleCount: number;
  countdownSeconds: number;
  medalThresholds: {
    platinumTime: number;
    goldTime: number;
    silverTime: number;
    bronzeTime: number;
  };
  seeds: string[];
}

export interface TimeAttackRecord {
  setId: string;
  completedCount: number;
  bestScore: number;
  bestTimeSeconds: number | null;
  bestMoves: number | null;
  bestMedal: TimeAttackMedal;
}

export interface ArcadeSaveData {
  endless: EndlessPersonalBest;
  timeAttack: Record<string, TimeAttackRecord>;
}

export type DailyAttemptMode = 'official' | 'practice';

export interface DailyPuzzleConfig extends LevelConfig {
  dateKey: string;
  challengeNumber: number;
  archetype:
    | 'conduit_relay'
    | 'synaptic_inversion'
    | 'dual_bifurcation'
    | 'quantum_portal'
    | 'logic_convergence';
  tierLabel: string;
}

export interface DailyRecord {
  dateKey: string;
  challengeNumber: number;
  completed: boolean;
  stars: number;
  score: number;
  moves: number;
  elapsedSeconds: number;
  hintsUsed: number;
}

export interface DailyStats {
  completedCount: number;
  attemptedCount: number;
  currentStreak: number;
  longestStreak: number;
  bestMoves: number | null;
  bestTime: number | null;
  averageStars: number;
  averageScore: number;
  averageMoves: number;
}

export interface DailyProgressData {
  records: Record<string, DailyRecord>;
}

export interface SettingsState {
  soundEnabled: boolean;
  musicEnabled: boolean;
  animationsEnabled: boolean;
}

export interface LevelProgress {
  completed: boolean;
  stars: number;
  bestScore: number;
  bestMoves: number | null;
  bestTime: number | null;
}

export interface SaveData {
  schemaVersion?: number;
  unlockedLevels: number[];
  levels: Record<number, LevelProgress>;
  settings: SettingsState;
  lastPlayedLevel?: number | null;
  daily?: DailyProgressData;
}
