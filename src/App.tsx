import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Award, RefreshCw, WifiOff, Zap } from 'lucide-react';
import { createBrowserConnectivity } from './game/connectivity';
import { CyberBackground } from './components/CyberBackground';
import { GameBoard } from './components/GameBoard';
import { GameHUD } from './components/GameHUD';
import { LoadingScreen } from './components/LoadingScreen';
import { MainMenu } from './components/MainMenu';
import {
  ACHIEVEMENT_CATALOG,
  computePlayerStatistics,
  evaluateAchievements,
  loadProfileSave,
  persistProfileSave,
  recordRestartBreak,
  recordWinMetrics,
} from './game/achievements';
import {
  buildTimeAttackPuzzles,
  calculateEndlessStageScore,
  calculateTimeAttackScore,
  generateEndlessStage,
  generateRunSeed,
  getTimeAttackMedalsEarned,
  getTimeAttackSetById,
  hashGridLayout,
  loadArcadeSave,
  recordEndlessRun,
  recordTimeAttackRun,
  TIME_ATTACK_SETS,
  type EndlessStageScoreBreakdown,
  type TimeAttackScoreBreakdown,
} from './game/arcadeModes';
import { soundEngine } from './game/audio';
import {
  applyHintToBoard,
  calculateScore,
  createBoardFromLevel,
  evaluateCircuit,
  interactWithTile,
} from './game/circuit';
import {
  computeDailyStats,
  generateDailyPuzzle,
  getMsUntilNextDailyUtc,
  getUtcDateKey,
} from './game/daily';
import { cloneGrid, loadCustomPuzzles } from './game/forge';
import { getLevelById, LEVELS } from './game/levels';
import {
  cacheDailyPuzzleSnapshot,
  isRunningStandalone,
  registerServiceWorker,
  type BeforeInstallPromptEvent,
} from './game/pwa';
import { createUpdateFlow, type UpdateFlow } from './game/updateFlow';
import {
  createReplayAction,
  createReplayRecord,
  loadReplays,
  saveReplayRecord,
} from './game/replay';
import {
  getBestTotalScore,
  getCompletedLevelsCount,
  getCompletionPercentage,
  getContinueLevelId,
  getHighestUnlockedLevel,
  getLevelUnlockStatus,
  getTotalStars,
  hasSavedProgress,
  loadSaveData,
  persistSaveData,
  recordDailyChallengeResult,
  recordLevelCompletion,
  resetProgressData,
} from './game/storage';
import type {
  AchievementDefinition,
  ArcadeSaveData,
  CustomPuzzleRecord,
  DailyAttemptMode,
  EndlessPuzzleConfig,
  FailureReason,
  GameMode,
  GameStatus,
  LevelConfig,
  ProfileSaveData,
  ReplayAction,
  ReplayRecord,
  SaveData,
  ScoreBreakdown,
  Screen,
  SettingsState,
  TileBlueprint,
  TileState,
} from './game/types';

// Non-initial screens and modals are split into on-demand chunks. Each wrapper keeps the
// original component name and props, so call sites are unchanged. The chunks are emitted to
// assets/ and listed in the generated service worker precache, so they work offline.
function withSuspense<P extends object>(
  Component: React.LazyExoticComponent<React.ComponentType<P>>
): React.FC<P> {
  const Wrapped: React.FC<P> = (props) => (
    <Suspense fallback={null}>
      <Component {...props} />
    </Suspense>
  );
  return Wrapped;
}

const Achievements = withSuspense(
  lazy(() => import('./components/Achievements').then((m) => ({ default: m.Achievements })))
);
const ArcadeResultModal = withSuspense(
  lazy(() => import('./components/ArcadeResultModal').then((m) => ({ default: m.ArcadeResultModal })))
);
const CircuitForge = withSuspense(
  lazy(() => import('./components/CircuitForge').then((m) => ({ default: m.CircuitForge })))
);
const DailyChallenge = withSuspense(
  lazy(() => import('./components/DailyChallenge').then((m) => ({ default: m.DailyChallenge })))
);
const EndlessHub = withSuspense(
  lazy(() => import('./components/EndlessHub').then((m) => ({ default: m.EndlessHub })))
);
const HowToPlay = withSuspense(
  lazy(() => import('./components/HowToPlay').then((m) => ({ default: m.HowToPlay })))
);
const LevelSelector = withSuspense(
  lazy(() => import('./components/LevelSelector').then((m) => ({ default: m.LevelSelector })))
);
const PauseMenu = withSuspense(
  lazy(() => import('./components/PauseMenu').then((m) => ({ default: m.PauseMenu })))
);
const ReplayViewer = withSuspense(
  lazy(() => import('./components/ReplayViewer').then((m) => ({ default: m.ReplayViewer })))
);
const Settings = withSuspense(
  lazy(() => import('./components/Settings').then((m) => ({ default: m.Settings })))
);
const Statistics = withSuspense(
  lazy(() => import('./components/Statistics').then((m) => ({ default: m.Statistics })))
);
const TimeAttackHub = withSuspense(
  lazy(() => import('./components/TimeAttackHub').then((m) => ({ default: m.TimeAttackHub })))
);
const WinScreen = withSuspense(
  lazy(() => import('./components/WinScreen').then((m) => ({ default: m.WinScreen })))
);

const INITIAL_HINTS = 3;

// Catches a failed on-demand chunk load (for example, a first visit that goes offline before
// the service worker has precached the screen) and offers a path back to the main menu.
class ScreenErrorBoundary extends React.Component<
  { children: React.ReactNode; onReset: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): React.ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="screen-load-error" role="alert">
        <p>THIS SCREEN COULD NOT BE LOADED. CONNECT ONCE TO CACHE IT FOR OFFLINE USE.</p>
        <button
          type="button"
          className="util-btn"
          onClick={() => {
            // A failed lazy import stays rejected for the life of the document, and browsers do
            // not re-request a failed module URL in the same page. A fresh load is the only
            // reliable recovery. Saves live in localStorage and are unaffected by the reload.
            this.props.onReset();
            window.location.reload();
          }}
        >
          <span>RETURN TO MENU</span>
        </button>
      </div>
    );
  }
}

export const App: React.FC = () => {
  const [hasBooted, setHasBooted] = useState(false);
  const [saveData, setSaveData] = useState<SaveData>(() => loadSaveData());
  const [customPuzzles, setCustomPuzzles] = useState<CustomPuzzleRecord[]>(() =>
    loadCustomPuzzles()
  );
  const [replays, setReplays] = useState<ReplayRecord[]>(() => loadReplays());
  const [arcadeSave, setArcadeSave] = useState<ArcadeSaveData>(() => loadArcadeSave());
  const [profileSave, setProfileSave] = useState<ProfileSaveData>(() => loadProfileSave());
  const [achievementToast, setAchievementToast] = useState<AchievementDefinition | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [waitingSwReg, setWaitingSwReg] = useState<ServiceWorkerRegistration | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] = useState<BeforeInstallPromptEvent | null>(
    null
  );
  const updateFlowRef = useRef<UpdateFlow | null>(null);
  const [activeReplayId, setActiveReplayId] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [settingsReturnScreen, setSettingsReturnScreen] = useState<Screen>('menu');

  // UTC Daily Challenge clock & deterministic daily puzzle
  const [todayUtcKey, setTodayUtcKey] = useState<string>(() => getUtcDateKey());
  const [msUntilNextDaily, setMsUntilNextDaily] = useState<number>(() =>
    getMsUntilNextDailyUtc()
  );
  const dailyPuzzle = useMemo(() => generateDailyPuzzle(todayUtcKey), [todayUtcKey]);

  const [gameMode, setGameMode] = useState<GameMode>('campaign');
  const [dailyAttemptMode, setDailyAttemptMode] = useState<DailyAttemptMode>('official');

  // Endless Mode run state
  const [endlessSeed, setEndlessSeed] = useState<string>('ENDLESS-ALPHA');
  const [endlessStagePuzzle, setEndlessStagePuzzle] = useState<EndlessPuzzleConfig>(() =>
    generateEndlessStage('ENDLESS-ALPHA', 1)
  );
  const [endlessCleared, setEndlessCleared] = useState(0);
  const [endlessRunScore, setEndlessRunScore] = useState(0);
  const [endlessTotalMoves, setEndlessTotalMoves] = useState(0);
  const [endlessTotalTime, setEndlessTotalTime] = useState(0);
  const [endlessStageBreakdown, setEndlessStageBreakdown] =
    useState<EndlessStageScoreBreakdown | null>(null);
  const [endlessRunOverInfo, setEndlessRunOverInfo] = useState<{
    isNewRecord: boolean;
    reason: string;
  } | null>(null);
  const endlessSeenHashesRef = useRef<Set<string>>(new Set());

  // Time Attack gauntlet state
  const [taSetId, setTaSetId] = useState<string>(TIME_ATTACK_SETS[0].id);
  const [taPuzzles, setTaPuzzles] = useState<EndlessPuzzleConfig[]>([]);
  const [taIndex, setTaIndex] = useState(0);
  const [taTotalMoves, setTaTotalMoves] = useState(0);
  const [taTotalHints, setTaTotalHints] = useState(0);
  const [taResultInfo, setTaResultInfo] = useState<{
    won: boolean;
    breakdown: TimeAttackScoreBreakdown;
    isNewBest: boolean;
    puzzlesCleared: number;
    failureLabel?: string;
  } | null>(null);

  const [currentLevelId, setCurrentLevelId] = useState<number>(1);
  const campaignLevel = useMemo(
    () => getLevelById(currentLevelId) ?? LEVELS[0],
    [currentLevelId]
  );

  const activeLevel: LevelConfig = useMemo(() => {
    if (gameMode === 'daily') return dailyPuzzle;
    if (gameMode === 'endless') return endlessStagePuzzle;
    if (gameMode === 'timeAttack') return taPuzzles[taIndex] ?? endlessStagePuzzle;
    return campaignLevel;
  }, [gameMode, dailyPuzzle, endlessStagePuzzle, taPuzzles, taIndex, campaignLevel]);

  const [board, setBoard] = useState<TileState[][]>(() =>
    createBoardFromLevel(LEVELS[0])
  );
  const [moves, setMoves] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [remainingHints, setRemainingHints] = useState(INITIAL_HINTS);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [status, setStatus] = useState<GameStatus>('playing');
  const [failureReason, setFailureReason] = useState<FailureReason>(null);
  const [scoreBreakdown, setScoreBreakdown] = useState<ScoreBreakdown | null>(null);
  const [showResultModal, setShowResultModal] = useState(false);
  const [hintedTile, setHintedTile] = useState<{ row: number; col: number } | null>(null);
  const [signalTraceMode, setSignalTraceMode] = useState(false);

  const winModalTimerRef = useRef<number | null>(null);
  const hintClearTimerRef = useRef<number | null>(null);
  const elapsedSecondsRef = useRef(0);
  elapsedSecondsRef.current = elapsedSeconds;
  const movesRef = useRef(0);
  movesRef.current = moves;
  const hintsUsedRef = useRef(0);
  hintsUsedRef.current = hintsUsed;

  // Deterministic replay action log refs (Campaign & Daily)
  const sessionActionsRef = useRef<ReplayAction[]>([]);
  const sessionStartMsRef = useRef<number>(Date.now());
  const sessionInitialGridRef = useRef<TileBlueprint[][]>(cloneGrid(LEVELS[0].initialGrid));
  const lastSavedReplayIdRef = useRef<string | null>(null);

  const handleLoadingComplete = useCallback((loadedSave: SaveData) => {
    setSaveData(loadedSave);
    setHasBooted(true);
    setScreen('menu');
  }, []);

  // Tick UTC daily countdown once per second
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      const key = getUtcDateKey(now);
      setTodayUtcKey((prev) => (prev === key ? prev : key));
      setMsUntilNextDaily(getMsUntilNextDailyUtc(now));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Cache today's Daily Challenge snapshot locally for guaranteed offline availability
  useEffect(() => {
    cacheDailyPuzzleSnapshot(dailyPuzzle);
  }, [dailyPuzzle]);

  // PWA Service Worker registration, safe update detection, offline & install prompt listeners
  useEffect(() => {
    // Offline indicator state comes from the reachability monitor (M5; spec section 3).
    const monitor = createBrowserConnectivity((state) => setIsOnline(state !== 'offline'));
    monitor.start(typeof navigator === 'undefined' ? true : navigator.onLine);
    const onOnline = () => monitor.onOnline();
    const onOffline = () => monitor.onOffline();
    const onVisibility = () => monitor.onVisibilityChange(document.visibilityState !== 'hidden');
    const onPageShow = (e: PageTransitionEvent) => monitor.onPageShow(e.persisted);
    const onNetMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === 'NET_STATE' && typeof e.data.ok === 'boolean') {
        monitor.onNetState(e.data.ok);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      if (!isRunningStandalone()) {
        setInstallPromptEvent(e as BeforeInstallPromptEvent);
      }
    };
    const onAppInstalled = () => setInstallPromptEvent(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    let swCleanup: (() => void) | null = null;
    // The only reload that follows an accepted update (single reload path). Other open tabs have
    // the flag clear: their worker controller may switch on activation, but their page code
    // changes only when they reload.
    // Update acceptance and reload decisions (see src/game/updateFlow.ts).
    updateFlowRef.current = createUpdateFlow({
      postSkipWaiting: (worker) => worker.postMessage({ type: 'SKIP_WAITING' }),
      getRegistration: () => navigator.serviceWorker.getRegistration(),
      getController: () => navigator.serviceWorker.controller,
      clearBanner: () => setWaitingSwReg(null),
      reload: () => window.location.reload(),
    });
    const onControllerChange = () => updateFlowRef.current?.onControllerChange();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onNetMessage);
    }

    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      registerServiceWorker({
        onUpdateAvailable: (reg) => {
          setWaitingSwReg(reg);
          setUpdateDismissed(false);
        },
      }).then((handle) => {
        swCleanup = handle?.cleanup ?? null;
      });
    }

    return () => {
      monitor.stop();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onNetMessage);
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      }
      swCleanup?.();
    };
  }, []);

  const handleApplyPwaUpdate = () => {
    updateFlowRef.current?.accept(waitingSwReg);
  };

  const handleInstallApp = async () => {
    if (!installPromptEvent) return;
    soundEngine.playClick();
    await installPromptEvent.prompt();
    const choice = await installPromptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPromptEvent(null);
    }
  };

  // Sync settings with DOM and Web Audio engine
  useEffect(() => {
    document.documentElement.setAttribute(
      'data-animations',
      saveData.settings.animationsEnabled ? 'on' : 'off'
    );
    soundEngine.setSoundEnabled(saveData.settings.soundEnabled);
    soundEngine.setMusicEnabled(saveData.settings.musicEnabled);
  }, [saveData.settings]);

  // Persist Campaign & Daily SaveData once booted
  useEffect(() => {
    if (!hasBooted) return;
    persistSaveData(saveData);
  }, [saveData, hasBooted]);

  // Persist Profile SaveData & evaluate achievements whenever campaign, arcade, or forge saves change
  useEffect(() => {
    if (!hasBooted) return;
    setProfileSave((prev) => {
      const { profile, newlyUnlocked } = evaluateAchievements(prev, {
        saveData,
        arcadeSave,
        customPuzzles,
      });
      persistProfileSave(profile);
      if (newlyUnlocked.length > 0) {
        setAchievementToast(newlyUnlocked[0]);
        if (toastTimerRef.current !== null) {
          window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
          setAchievementToast(null);
        }, 4200);
      }
      return profile;
    });
  }, [hasBooted, saveData, arcadeSave, customPuzzles]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (winModalTimerRef.current !== null) {
        window.clearTimeout(winModalTimerRef.current);
      }
      if (hintClearTimerRef.current !== null) {
        window.clearTimeout(hintClearTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      soundEngine.stopMusic();
    };
  }, []);

  const evaluation = useMemo(() => evaluateCircuit(board), [board]);
  const taSetDef = useMemo(
    () => getTimeAttackSetById(taSetId) ?? TIME_ATTACK_SETS[0],
    [taSetId]
  );

  const activeTimeLimit =
    gameMode === 'timeAttack' ? taSetDef.countdownSeconds : activeLevel.timeLimit;
  const remainingSeconds = Math.max(0, activeTimeLimit - elapsedSeconds);

  const liveScore = useMemo(() => {
    if (gameMode === 'endless') {
      return endlessRunScore;
    }
    if (gameMode === 'timeAttack') {
      return taResultInfo?.breakdown.totalScore ?? taIndex * 1000;
    }
    if (status === 'won' && scoreBreakdown) {
      return scoreBreakdown.totalScore;
    }
    return calculateScore(activeLevel, moves, elapsedSeconds, hintsUsed).totalScore;
  }, [
    gameMode,
    endlessRunScore,
    taResultInfo,
    taIndex,
    status,
    scoreBreakdown,
    activeLevel,
    moves,
    elapsedSeconds,
    hintsUsed,
  ]);

  const clearPendingTimers = useCallback(() => {
    if (winModalTimerRef.current !== null) {
      window.clearTimeout(winModalTimerRef.current);
      winModalTimerRef.current = null;
    }
    if (hintClearTimerRef.current !== null) {
      window.clearTimeout(hintClearTimerRef.current);
      hintClearTimerRef.current = null;
    }
  }, []);

  // ==================== START HANDLERS FOR ALL 4 MODES ====================

  const startLevel = useCallback(
    (levelId: number, preserveReplaySession = false) => {
      const target = getLevelById(levelId) ?? LEVELS[0];
      clearPendingTimers();
      if (!preserveReplaySession) {
        sessionActionsRef.current = [];
        sessionStartMsRef.current = Date.now();
        sessionInitialGridRef.current = cloneGrid(target.initialGrid);
      }
      lastSavedReplayIdRef.current = null;
      setGameMode('campaign');
      setCurrentLevelId(target.id);
      setBoard(createBoardFromLevel(target));
      setMoves(0);
      setElapsedSeconds(0);
      setRemainingHints(INITIAL_HINTS);
      setHintsUsed(0);
      setStatus('playing');
      setFailureReason(null);
      setScoreBreakdown(null);
      setShowResultModal(false);
      setHintedTile(null);
      setSaveData((prev) =>
        prev.lastPlayedLevel === target.id
          ? prev
          : { ...prev, lastPlayedLevel: target.id }
      );
      setScreen('game');
    },
    [clearPendingTimers]
  );

  const startDailyChallenge = useCallback(
    (requestedMode: DailyAttemptMode, preserveReplaySession = false) => {
      clearPendingTimers();
      const alreadyRecorded = Boolean(saveData.daily?.records[dailyPuzzle.dateKey]);
      const effectiveMode: DailyAttemptMode = alreadyRecorded ? 'practice' : requestedMode;

      if (!preserveReplaySession) {
        sessionActionsRef.current = [];
        sessionStartMsRef.current = Date.now();
        sessionInitialGridRef.current = cloneGrid(dailyPuzzle.initialGrid);
      }
      lastSavedReplayIdRef.current = null;
      setGameMode('daily');
      setDailyAttemptMode(effectiveMode);
      setBoard(createBoardFromLevel(dailyPuzzle));
      setMoves(0);
      setElapsedSeconds(0);
      setRemainingHints(INITIAL_HINTS);
      setHintsUsed(0);
      setStatus('playing');
      setFailureReason(null);
      setScoreBreakdown(null);
      setShowResultModal(false);
      setHintedTile(null);
      setScreen('game');
    },
    [clearPendingTimers, dailyPuzzle, saveData.daily]
  );

  const startEndlessRun = useCallback(
    (seed: string) => {
      clearPendingTimers();
      const cleanSeed = seed.trim().toUpperCase() || generateRunSeed();
      const seen = new Set<string>();
      const firstStage = generateEndlessStage(cleanSeed, 1, seen);
      seen.add(hashGridLayout(firstStage.initialGrid));
      endlessSeenHashesRef.current = seen;

      setGameMode('endless');
      setEndlessSeed(cleanSeed);
      setEndlessStagePuzzle(firstStage);
      setEndlessCleared(0);
      setEndlessRunScore(0);
      setEndlessTotalMoves(0);
      setEndlessTotalTime(0);
      setEndlessStageBreakdown(null);
      setEndlessRunOverInfo(null);

      setBoard(createBoardFromLevel(firstStage));
      setMoves(0);
      setElapsedSeconds(0);
      setRemainingHints(INITIAL_HINTS);
      setHintsUsed(0);
      setStatus('playing');
      setFailureReason(null);
      setScoreBreakdown(null);
      setShowResultModal(false);
      setHintedTile(null);
      setScreen('game');
    },
    [clearPendingTimers]
  );

  const advanceEndlessStage = useCallback(() => {
    clearPendingTimers();
    const nextStageNum = endlessStagePuzzle.stageNumber + 1;
    const nextPuzzle = generateEndlessStage(
      endlessSeed,
      nextStageNum,
      endlessSeenHashesRef.current
    );
    endlessSeenHashesRef.current.add(hashGridLayout(nextPuzzle.initialGrid));

    setEndlessStagePuzzle(nextPuzzle);
    setEndlessStageBreakdown(null);
    setBoard(createBoardFromLevel(nextPuzzle));
    setMoves(0);
    setElapsedSeconds(0);
    setRemainingHints(INITIAL_HINTS);
    setHintsUsed(0);
    setStatus('playing');
    setShowResultModal(false);
    setHintedTile(null);
  }, [clearPendingTimers, endlessSeed, endlessStagePuzzle.stageNumber]);

  const finishEndlessRun = useCallback(
    (reason: string, finalCleared: number, finalScore: number, finalMoves: number, finalTime: number) => {
      const res = recordEndlessRun(arcadeSave, {
        levelsCleared: finalCleared,
        runScore: finalScore,
        totalMoves: finalMoves,
        totalTimeSeconds: finalTime,
        seed: endlessSeed,
      });
      setArcadeSave(res.data);
      setEndlessStageBreakdown(null);
      setEndlessRunOverInfo({ isNewRecord: res.isNewRecord, reason });
      setStatus('failed');
      setShowResultModal(true);
    },
    [arcadeSave, endlessSeed]
  );

  const startTimeAttackSet = useCallback(
    (setId: string) => {
      clearPendingTimers();
      const puzzles = buildTimeAttackPuzzles(setId);
      setGameMode('timeAttack');
      setTaSetId(setId);
      setTaPuzzles(puzzles);
      setTaIndex(0);
      setTaTotalMoves(0);
      setTaTotalHints(0);
      setTaResultInfo(null);

      setBoard(createBoardFromLevel(puzzles[0]));
      setMoves(0);
      setElapsedSeconds(0);
      setRemainingHints(INITIAL_HINTS);
      setHintsUsed(0);
      setStatus('playing');
      setFailureReason(null);
      setScoreBreakdown(null);
      setShowResultModal(false);
      setHintedTile(null);
      setScreen('game');
    },
    [clearPendingTimers]
  );

  const handleRestartActive = useCallback(() => {
    if (gameMode === 'endless') {
      return; // Endless uses Pause -> End Run & Save or New Run
    }
    if (gameMode === 'timeAttack') {
      soundEngine.playClick();
      startTimeAttackSet(taSetId);
      return;
    }
    if (gameMode === 'daily') {
      if (dailyAttemptMode === 'official' && (status === 'playing' || status === 'paused')) {
        return;
      }
      soundEngine.playClick();
      const midSession = status === 'playing' || status === 'paused';
      if (midSession && sessionActionsRef.current.length > 0) {
        sessionActionsRef.current.push(
          createReplayAction(
            sessionActionsRef.current.length,
            Date.now() - sessionStartMsRef.current,
            'restart'
          )
        );
      }
      startDailyChallenge('practice', midSession && sessionActionsRef.current.length > 0);
      return;
    }
    soundEngine.playClick();
    const midSession = status === 'playing' || status === 'paused';
    if (midSession && movesRef.current > 0) {
      setProfileSave((prev) => {
        const next = recordRestartBreak(prev, movesRef.current, elapsedSecondsRef.current);
        persistProfileSave(next);
        return next;
      });
    }
    if (midSession && sessionActionsRef.current.length > 0) {
      sessionActionsRef.current.push(
        createReplayAction(
          sessionActionsRef.current.length,
          Date.now() - sessionStartMsRef.current,
          'restart'
        )
      );
    }
    startLevel(campaignLevel.id, midSession && sessionActionsRef.current.length > 0);
  }, [
    gameMode,
    taSetId,
    startTimeAttackSet,
    dailyAttemptMode,
    status,
    startDailyChallenge,
    startLevel,
    campaignLevel.id,
  ]);

  // ==================== VICTORY & FAILURE HANDLERS ====================

  const triggerVictory = useCallback(
    (
      finalMoves: number,
      finalElapsed: number,
      finalHintsUsed: number,
      finalEval?: ReturnType<typeof evaluateCircuit>,
      solvedBoard?: TileState[][]
    ) => {
      soundEngine.playWin();

      // Update lifetime metrics & achievement evaluation immediately on every clear
      setProfileSave((prev) => {
        const withMetrics = recordWinMetrics(prev, {
          board: solvedBoard ?? board,
          moves: finalMoves,
          parMoves: activeLevel.parMoves,
          elapsedSeconds: finalElapsed,
          parTime: activeLevel.parTime,
          hintsUsed: finalHintsUsed,
        });
        const { profile, newlyUnlocked } = evaluateAchievements(withMetrics, {
          saveData,
          arcadeSave,
          customPuzzles,
        });
        persistProfileSave(profile);
        if (newlyUnlocked.length > 0) {
          setAchievementToast(newlyUnlocked[0]);
          if (toastTimerRef.current !== null) {
            window.clearTimeout(toastTimerRef.current);
          }
          toastTimerRef.current = window.setTimeout(() => {
            setAchievementToast(null);
          }, 4200);
        }
        return profile;
      });

      // ENDLESS MODE
      if (gameMode === 'endless') {
        const stageScoreInfo = calculateEndlessStageScore(
          endlessStagePuzzle,
          finalMoves,
          finalElapsed,
          finalHintsUsed
        );
        const nextCleared = endlessCleared + 1;
        const nextScore = endlessRunScore + stageScoreInfo.stageScore;
        const nextMoves = endlessTotalMoves + finalMoves;
        const nextTime = endlessTotalTime + finalElapsed;

        setStatus('won');
        setEndlessCleared(nextCleared);
        setEndlessRunScore(nextScore);
        setEndlessTotalMoves(nextMoves);
        setEndlessTotalTime(nextTime);
        setEndlessStageBreakdown(stageScoreInfo);

        const delay = saveData.settings.animationsEnabled ? 380 : 80;
        winModalTimerRef.current = window.setTimeout(() => {
          setShowResultModal(true);
        }, delay);
        return;
      }

      // TIME ATTACK MODE
      if (gameMode === 'timeAttack') {
        const nextTotalMoves = taTotalMoves + finalMoves;
        const nextTotalHints = taTotalHints + finalHintsUsed;
        setTaTotalMoves(nextTotalMoves);
        setTaTotalHints(nextTotalHints);

        const isLastPuzzle = taIndex + 1 >= taPuzzles.length;
        if (!isLastPuzzle) {
          // Smoothly advance to next fixed puzzle while continuous countdown keeps running
          setStatus('won');
          const nextIdx = taIndex + 1;
          const nextPuzzle = taPuzzles[nextIdx];
          winModalTimerRef.current = window.setTimeout(() => {
            setTaIndex(nextIdx);
            setBoard(createBoardFromLevel(nextPuzzle));
            setMoves(0);
            setHintsUsed(0);
            setHintedTile(null);
            setStatus('playing');
          }, saveData.settings.animationsEnabled ? 360 : 80);
          return;
        }

        // Final Time Attack puzzle cleared -> stop clock, award medal & save PB
        setStatus('won');
        const totalParMoves = taPuzzles.reduce((sum, p) => sum + p.parMoves, 0);
        const taBreakdown = calculateTimeAttackScore(
          taSetDef,
          nextTotalMoves,
          totalParMoves,
          finalElapsed,
          nextTotalHints,
          true
        );
        const saved = recordTimeAttackRun(arcadeSave, {
          setId: taSetDef.id,
          score: taBreakdown.totalScore,
          elapsedSeconds: finalElapsed,
          totalMoves: nextTotalMoves,
          medal: taBreakdown.medal,
        });
        setArcadeSave(saved.data);
        setTaResultInfo({
          won: true,
          breakdown: taBreakdown,
          isNewBest: saved.isNewBest,
          puzzlesCleared: taPuzzles.length,
        });

        winModalTimerRef.current = window.setTimeout(() => {
          setShowResultModal(true);
        }, saveData.settings.animationsEnabled ? 400 : 80);
        return;
      }

      // CAMPAIGN & DAILY MODES (existing rules preserved 100% untouched)
      const breakdown = calculateScore(
        activeLevel,
        finalMoves,
        finalElapsed,
        finalHintsUsed
      );
      setStatus('won');
      setScoreBreakdown(breakdown);

      const completeAction = createReplayAction(
        sessionActionsRef.current.length,
        Date.now() - sessionStartMsRef.current,
        'complete',
        { evaluation: finalEval }
      );
      const recordedActions = [...sessionActionsRef.current, completeAction];
      const newReplay = createReplayRecord({
        mode: gameMode,
        levelId: gameMode === 'daily' ? dailyPuzzle.challengeNumber : campaignLevel.id,
        levelName: activeLevel.name,
        dateKey: gameMode === 'daily' ? dailyPuzzle.dateKey : undefined,
        initialGrid: sessionInitialGridRef.current,
        actions: recordedActions,
        totalMoves: finalMoves,
        elapsedSeconds: finalElapsed,
        hintsUsed: finalHintsUsed,
        stars: breakdown.stars,
        score: breakdown.totalScore,
      });
      lastSavedReplayIdRef.current = newReplay.id;
      setReplays((prev) => saveReplayRecord(prev, newReplay));

      if (gameMode === 'daily') {
        if (dailyAttemptMode === 'official') {
          setSaveData(
            (prev) =>
              recordDailyChallengeResult(prev, {
                dateKey: dailyPuzzle.dateKey,
                challengeNumber: dailyPuzzle.challengeNumber,
                completed: true,
                stars: breakdown.stars,
                score: breakdown.totalScore,
                moves: finalMoves,
                elapsedSeconds: finalElapsed,
                hintsUsed: finalHintsUsed,
              }).save
          );
        }
      } else {
        setSaveData((prev) =>
          recordLevelCompletion(
            prev,
            campaignLevel.id,
            breakdown.totalScore,
            breakdown.stars,
            finalMoves,
            finalElapsed,
            LEVELS.length
          )
        );
      }

      const delay = saveData.settings.animationsEnabled ? 420 : 80;
      winModalTimerRef.current = window.setTimeout(() => {
        setShowResultModal(true);
      }, delay);
    },
    [
      activeLevel,
      arcadeSave,
      board,
      campaignLevel.id,
      customPuzzles,
      dailyAttemptMode,
      dailyPuzzle.challengeNumber,
      dailyPuzzle.dateKey,
      endlessCleared,
      endlessRunScore,
      endlessStagePuzzle,
      endlessTotalMoves,
      endlessTotalTime,
      gameMode,
      saveData,
      taIndex,
      taPuzzles,
      taSetDef,
      taTotalHints,
      taTotalMoves,
    ]
  );

  const triggerFailure = useCallback(
    (reason: FailureReason) => {
      soundEngine.playFail();

      if (gameMode === 'endless') {
        const msg =
          reason === 'timeout'
            ? `Timed out on Stage ${endlessStagePuzzle.stageNumber} (${endlessStagePuzzle.tier}).`
            : `Move limit exceeded on Stage ${endlessStagePuzzle.stageNumber}.`;
        finishEndlessRun(
          msg,
          endlessCleared,
          endlessRunScore,
          endlessTotalMoves + movesRef.current,
          endlessTotalTime + elapsedSecondsRef.current
        );
        return;
      }

      if (gameMode === 'timeAttack') {
        setStatus('failed');
        const failMoves = taTotalMoves + movesRef.current;
        setTaResultInfo({
          won: false,
          breakdown: calculateTimeAttackScore(taSetDef, failMoves, 0, elapsedSecondsRef.current, taTotalHints, false),
          isNewBest: false,
          puzzlesCleared: taIndex,
          failureLabel:
            reason === 'timeout'
              ? `Countdown expired on circuit ${taIndex + 1} of ${taPuzzles.length}.`
              : `Move limit exceeded on circuit ${taIndex + 1} of ${taPuzzles.length}.`,
        });
        setShowResultModal(true);
        return;
      }

      setStatus('failed');
      setFailureReason(reason);

      if (gameMode === 'daily' && dailyAttemptMode === 'official') {
        setSaveData(
          (prev) =>
            recordDailyChallengeResult(prev, {
              dateKey: dailyPuzzle.dateKey,
              challengeNumber: dailyPuzzle.challengeNumber,
              completed: false,
              stars: 0,
              score: 0,
              moves: movesRef.current,
              elapsedSeconds: elapsedSecondsRef.current,
              hintsUsed: hintsUsedRef.current,
            }).save
        );
      }

      setShowResultModal(true);
    },
    [
      dailyAttemptMode,
      dailyPuzzle.challengeNumber,
      dailyPuzzle.dateKey,
      endlessCleared,
      endlessRunScore,
      endlessStagePuzzle.stageNumber,
      endlessStagePuzzle.tier,
      endlessTotalMoves,
      endlessTotalTime,
      finishEndlessRun,
      gameMode,
      taIndex,
      taPuzzles.length,
      taSetDef,
      taTotalHints,
      taTotalMoves,
    ]
  );

  // Pure 1-second timer
  useEffect(() => {
    if (screen !== 'game' || status !== 'playing') {
      return;
    }

    const intervalId = window.setInterval(() => {
      setElapsedSeconds((prev) => Math.min(activeTimeLimit, prev + 1));
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [screen, status, activeTimeLimit]);

  // Dedicated timeout effect
  useEffect(() => {
    if (screen === 'game' && status === 'playing' && elapsedSeconds >= activeTimeLimit) {
      triggerFailure('timeout');
    }
  }, [screen, status, elapsedSeconds, activeTimeLimit, triggerFailure]);

  const handleTileInteract = useCallback(
    (row: number, col: number) => {
      if (status !== 'playing') return;

      const result = interactWithTile(board, row, col);
      if (!result.changed) return;

      if (result.action === 'toggle') {
        soundEngine.playSwitch(Boolean(result.board[row][col].isOn));
      } else {
        soundEngine.playRotate();
      }

      const nextMoves = moves + 1;
      movesRef.current = nextMoves;
      setBoard(result.board);
      setMoves(nextMoves);

      const evalResult = evaluateCircuit(result.board);
      if (gameMode === 'campaign' || gameMode === 'daily') {
        const updatedTile = result.board[row][col];
        sessionActionsRef.current.push(
          createReplayAction(
            sessionActionsRef.current.length,
            Date.now() - sessionStartMsRef.current,
            result.action === 'toggle' ? 'toggle' : 'rotate',
            {
              row,
              col,
              rotation: updatedTile.rotation,
              isOn: updatedTile.isOn,
              evaluation: evalResult,
            }
          )
        );
      }

      if (evalResult.isWon) {
        triggerVictory(nextMoves, elapsedSecondsRef.current, hintsUsed, evalResult, result.board);
      } else if (nextMoves >= activeLevel.maxMoves) {
        triggerFailure('moves');
      }
    },
    [
      activeLevel.maxMoves,
      board,
      gameMode,
      hintsUsed,
      moves,
      status,
      triggerFailure,
      triggerVictory,
    ]
  );

  // Tiles receive a stable callback, so the board re-renders only the tiles whose data changed.
  // The latest handler is read from a ref, updated after every commit, so clicks always see current state.
  const handleTileInteractRef = useRef(handleTileInteract);
  useLayoutEffect(() => {
    handleTileInteractRef.current = handleTileInteract;
  });
  const stableTileInteract = useCallback((row: number, col: number) => {
    handleTileInteractRef.current(row, col);
  }, []);

  const handleUseHint = useCallback(() => {
    if (status !== 'playing' || remainingHints <= 0) return;

    const hintResult = applyHintToBoard(board, activeLevel);
    if (!hintResult.hintedTile) return;

    soundEngine.playHint();
    const nextHintsUsed = hintsUsed + 1;
    hintsUsedRef.current = nextHintsUsed;
    setBoard(hintResult.board);
    setRemainingHints((prev) => prev - 1);
    setHintsUsed(nextHintsUsed);
    setHintedTile(hintResult.hintedTile);

    if (hintClearTimerRef.current !== null) {
      window.clearTimeout(hintClearTimerRef.current);
    }
    hintClearTimerRef.current = window.setTimeout(() => {
      setHintedTile(null);
    }, 1600);

    const evalResult = evaluateCircuit(hintResult.board);
    if (gameMode === 'campaign' || gameMode === 'daily') {
      const hintedCell = hintResult.board[hintResult.hintedTile.row][hintResult.hintedTile.col];
      sessionActionsRef.current.push(
        createReplayAction(
          sessionActionsRef.current.length,
          Date.now() - sessionStartMsRef.current,
          'hint',
          {
            row: hintResult.hintedTile.row,
            col: hintResult.hintedTile.col,
            rotation: hintedCell.rotation,
            isOn: hintedCell.isOn,
            evaluation: evalResult,
          }
        )
      );
    }

    if (evalResult.isWon) {
      triggerVictory(moves, elapsedSecondsRef.current, nextHintsUsed, evalResult, hintResult.board);
    }
  }, [
    activeLevel,
    board,
    gameMode,
    hintsUsed,
    moves,
    remainingHints,
    status,
    triggerVictory,
  ]);

  // Keyboard shortcuts during gameplay
  useEffect(() => {
    if (screen !== 'game') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        if (status === 'playing') {
          soundEngine.playClick();
          setStatus('paused');
        } else if (status === 'paused') {
          soundEngine.playClick();
          setStatus('playing');
        }
      } else if (e.key.toLowerCase() === 'r' && (status === 'playing' || status === 'paused')) {
        handleRestartActive();
      } else if (e.key.toLowerCase() === 'h' && status === 'playing') {
        handleUseHint();
      } else if (e.key.toLowerCase() === 't' && (status === 'playing' || status === 'paused')) {
        soundEngine.playClick();
        setSignalTraceMode((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, status, handleRestartActive, handleUseHint]);

  const handleUpdateSettings = (next: SettingsState) => {
    setSaveData((prev) => ({ ...prev, settings: next }));
    if (next.soundEnabled) {
      soundEngine.setSoundEnabled(true);
      soundEngine.playClick();
    }
  };

  const handleToggleSound = () => {
    handleUpdateSettings({
      ...saveData.settings,
      soundEnabled: !saveData.settings.soundEnabled,
    });
  };

  const handleToggleMusic = () => {
    handleUpdateSettings({
      ...saveData.settings,
      musicEnabled: !saveData.settings.musicEnabled,
    });
  };

  const handleResetProgress = () => {
    soundEngine.playClick();
    clearPendingTimers();
    setSaveData((prev) => resetProgressData(prev));
    setGameMode('campaign');
    setCurrentLevelId(1);
    setBoard(createBoardFromLevel(LEVELS[0]));
    setMoves(0);
    setElapsedSeconds(0);
    setRemainingHints(INITIAL_HINTS);
    setHintsUsed(0);
    setStatus('playing');
    setFailureReason(null);
    setScoreBreakdown(null);
    setShowResultModal(false);
    setHintedTile(null);
    if (settingsReturnScreen === 'game') {
      setSettingsReturnScreen('menu');
    }
  };

  const bestTotalScore = getBestTotalScore(saveData);
  const totalStars = getTotalStars(saveData);
  const completedLevels = getCompletedLevelsCount(saveData);
  const highestUnlocked = getHighestUnlockedLevel(saveData);
  const completionPercentage = getCompletionPercentage(saveData, LEVELS.length);
  const savedGameExists = hasSavedProgress(saveData);
  const continueLevelId = getContinueLevelId(saveData);
  const nextLevelStatus =
    gameMode === 'campaign' && campaignLevel.id < LEVELS.length
      ? getLevelUnlockStatus(saveData, campaignLevel.id + 1)
      : null;

  const todayDailyRecord = saveData.daily?.records[dailyPuzzle.dateKey] ?? null;
  const dailyStats = useMemo(
    () => computeDailyStats(saveData.daily, todayUtcKey),
    [saveData.daily, todayUtcKey]
  );
  const playerStats = useMemo(
    () =>
      computePlayerStatistics({
        profile: profileSave,
        saveData,
        arcadeSave,
        customPuzzles,
        replays,
        todayUtcKey,
      }),
    [profileSave, saveData, arcadeSave, customPuzzles, replays, todayUtcKey]
  );
  const dailyMeta =
    gameMode === 'daily'
      ? { challengeNumber: dailyPuzzle.challengeNumber, attemptMode: dailyAttemptMode }
      : null;

  const arcadeMeta =
    gameMode === 'endless'
      ? {
          pill: `ENDLESS LVL ${String(endlessStagePuzzle.stageNumber).padStart(2, '0')}`,
          badge: endlessStagePuzzle.tier,
          badgeVariant: 'cyan' as const,
          disableRestart: true,
        }
      : gameMode === 'timeAttack'
        ? {
            pill: `GAUNTLET ${taIndex + 1} / ${taPuzzles.length}`,
            badge: taSetDef.name,
            badgeVariant: 'green' as const,
            disableRestart: false,
          }
        : null;

  const pauseModeContext =
    gameMode === 'endless'
      ? {
          eyebrow: `ENDLESS LVL ${endlessStagePuzzle.stageNumber} // SEED ${endlessSeed}`,
          hubLabel: 'ENDLESS',
          disableRestart: true,
          onEndRun: () => {
            soundEngine.playClick();
            finishEndlessRun(
              `Run banked at Stage ${endlessStagePuzzle.stageNumber} (${endlessCleared} cleared).`,
              endlessCleared,
              endlessRunScore,
              endlessTotalMoves + moves,
              endlessTotalTime + elapsedSeconds
            );
          },
        }
      : gameMode === 'timeAttack'
        ? {
            eyebrow: `TIME ATTACK // ${taSetDef.name} (${taIndex + 1}/${taPuzzles.length})`,
            hubLabel: 'GAUNTLETS',
            restartLabel: 'RESTART GAUNTLET',
          }
        : null;

  return (
    <>
      <CyberBackground />

      {!isOnline && (
        <div className="pwa-offline-pill" role="status" aria-live="polite">
          <WifiOff size={13} />
          <span>OFFLINE MODE · LOCAL SAVES ACTIVE</span>
        </div>
      )}

      {waitingSwReg && !updateDismissed && (
        <div className="pwa-update-banner" role="alert">
          <div className="pwa-update-banner__text">
            <strong>NEW VERSION AVAILABLE</strong>
            <span>
              {screen === 'game' && status === 'playing'
                ? 'Finish your current grid or update now — saved progress is preserved.'
                : 'Reload GRIDBREAK to activate the latest cached release.'}
            </span>
          </div>
          <div className="pwa-update-banner__actions">
            <button
              type="button"
              className="util-btn util-btn--green"
              onClick={handleApplyPwaUpdate}
            >
              <RefreshCw size={13} />
              <span>UPDATE &amp; RELOAD</span>
            </button>
            <button
              type="button"
              className="util-btn"
              onClick={() => setUpdateDismissed(true)}
            >
              <span>LATER</span>
            </button>
          </div>
        </div>
      )}

      {achievementToast && (
        <div className="achievement-toast" role="status" aria-live="polite">
          <Award size={18} color="#39FF88" />
          <div>
            <span className="achievement-toast__label">ACHIEVEMENT UNLOCKED</span>
            <strong className="achievement-toast__title">{achievementToast.name}</strong>
          </div>
        </div>
      )}

      <main className="app-shell">
        <ScreenErrorBoundary
          onReset={() => {
            soundEngine.playClick();
            clearPendingTimers();
            setScreen('menu');
          }}
        >
        {!hasBooted && screen === 'loading' && (
          <LoadingScreen onInitialized={handleLoadingComplete} />
        )}

        {hasBooted && screen === 'menu' && (
          <MainMenu
            bestTotalScore={bestTotalScore}
            totalStars={totalStars}
            completedLevels={completedLevels}
            highestUnlockedLevel={highestUnlocked}
            completionPercentage={completionPercentage}
            hasSavedGame={savedGameExists}
            continueLevelId={continueLevelId}
            dailyChallengeNumber={dailyPuzzle.challengeNumber}
            todayDailyRecord={todayDailyRecord}
            msUntilNextDaily={msUntilNextDaily}
            customPuzzleCount={customPuzzles.length}
            replayCount={replays.length}
            endlessHighestLevel={arcadeSave.endless.highestLevel}
            endlessBestScore={arcadeSave.endless.bestScore}
            timeAttackMedals={getTimeAttackMedalsEarned(arcadeSave)}
            timeAttackTotalSets={TIME_ATTACK_SETS.length}
            achievementsUnlocked={playerStats.achievementsUnlocked}
            achievementsTotal={ACHIEVEMENT_CATALOG.length}
            canInstallApp={installPromptEvent !== null}
            settings={saveData.settings}
            onInstallApp={handleInstallApp}
            onPlay={() => {
              soundEngine.playClick();
              startLevel(1);
            }}
            onContinue={() => {
              soundEngine.playClick();
              startLevel(continueLevelId);
            }}
            onDailyChallenge={() => {
              soundEngine.playClick();
              setScreen('daily');
            }}
            onEndlessMode={() => {
              soundEngine.playClick();
              setScreen('endless');
            }}
            onTimeAttack={() => {
              soundEngine.playClick();
              setScreen('timeAttack');
            }}
            onCircuitForge={() => {
              soundEngine.playClick();
              setScreen('forge');
            }}
            onReplays={() => {
              soundEngine.playClick();
              setActiveReplayId(replays[0]?.id ?? null);
              setScreen('replays');
            }}
            onAchievements={() => {
              soundEngine.playClick();
              setScreen('achievements');
            }}
            onStatistics={() => {
              soundEngine.playClick();
              setScreen('statistics');
            }}
            onLevelSelect={() => {
              soundEngine.playClick();
              setScreen('levels');
            }}
            onHowToPlay={() => {
              soundEngine.playClick();
              setScreen('howToPlay');
            }}
            onSettings={() => {
              soundEngine.playClick();
              setSettingsReturnScreen('menu');
              setScreen('settings');
            }}
            onToggleSound={handleToggleSound}
            onToggleMusic={handleToggleMusic}
          />
        )}

        {hasBooted && screen === 'daily' && (
          <DailyChallenge
            puzzle={dailyPuzzle}
            todayRecord={todayDailyRecord}
            stats={dailyStats}
            msUntilNext={msUntilNextDaily}
            onStartOfficial={() => {
              soundEngine.playClick();
              startDailyChallenge('official');
            }}
            onStartPractice={() => {
              soundEngine.playClick();
              startDailyChallenge('practice');
            }}
            onBack={() => {
              soundEngine.playClick();
              setScreen('menu');
            }}
          />
        )}

        {hasBooted && screen === 'endless' && (
          <EndlessHub
            best={arcadeSave.endless}
            onStartRun={(seed) => {
              soundEngine.playClick();
              startEndlessRun(seed);
            }}
            onBack={() => {
              soundEngine.playClick();
              setScreen('menu');
            }}
          />
        )}

        {hasBooted && screen === 'timeAttack' && (
          <TimeAttackHub
            records={arcadeSave.timeAttack}
            onStartSet={(id) => {
              soundEngine.playClick();
              startTimeAttackSet(id);
            }}
            onBack={() => {
              soundEngine.playClick();
              setScreen('menu');
            }}
          />
        )}

        {hasBooted && screen === 'forge' && (
          <CircuitForge
            puzzles={customPuzzles}
            onPuzzlesChange={setCustomPuzzles}
            onBack={() => {
              soundEngine.playClick();
              setScreen('menu');
            }}
          />
        )}

        {hasBooted && screen === 'replays' && (
          <ReplayViewer
            replays={replays}
            initialReplayId={activeReplayId}
            onReplaysChange={setReplays}
            onBack={() => {
              soundEngine.playClick();
              setScreen('menu');
            }}
          />
        )}

        {hasBooted && screen === 'achievements' && (
          <Achievements
            profile={profileSave}
            onBack={() => {
              soundEngine.playClick();
              setScreen('menu');
            }}
          />
        )}

        {hasBooted && screen === 'statistics' && (
          <Statistics
            stats={playerStats}
            onOpenAchievements={() => {
              soundEngine.playClick();
              setScreen('achievements');
            }}
            onBack={() => {
              soundEngine.playClick();
              setScreen('menu');
            }}
          />
        )}

        {hasBooted && screen === 'levels' && (
          <LevelSelector
            saveData={saveData}
            currentLevelId={currentLevelId}
            onSelectLevel={(id) => {
              soundEngine.playClick();
              startLevel(id);
            }}
            onOpenSettings={() => {
              soundEngine.playClick();
              setSettingsReturnScreen('levels');
              setScreen('settings');
            }}
            onBack={() => {
              soundEngine.playClick();
              setScreen('menu');
            }}
          />
        )}

        {hasBooted && screen === 'howToPlay' && (
          <HowToPlay
            onBack={() => {
              soundEngine.playClick();
              setScreen('menu');
            }}
            onStartPlaying={() => {
              soundEngine.playClick();
              startLevel(savedGameExists ? continueLevelId : 1);
            }}
          />
        )}

        {hasBooted && screen === 'settings' && (
          <Settings
            settings={saveData.settings}
            returnLabel={
              settingsReturnScreen === 'game'
                ? 'BACK TO GAME'
                : settingsReturnScreen === 'levels'
                  ? 'BACK TO LEVELS'
                  : null
            }
            onUpdateSettings={handleUpdateSettings}
            onResetProgress={handleResetProgress}
            onReturn={() => {
              soundEngine.playClick();
              setScreen(settingsReturnScreen);
            }}
            onBackToHome={() => {
              soundEngine.playClick();
              clearPendingTimers();
              setScreen('menu');
            }}
          />
        )}

        {hasBooted && screen === 'game' && (
          <div className="game-layout screen-transition">
            <GameHUD
              level={activeLevel}
              remainingSeconds={remainingSeconds}
              moves={moves}
              liveScore={liveScore}
              remainingHints={remainingHints}
              status={status}
              signalTraceMode={signalTraceMode}
              dailyMeta={dailyMeta}
              arcadeMeta={arcadeMeta}
              onToggleSignalTrace={() => {
                soundEngine.playClick();
                setSignalTraceMode((prev) => !prev);
              }}
              onHint={handleUseHint}
              onRestart={handleRestartActive}
              onPause={() => {
                soundEngine.playClick();
                setStatus('paused');
              }}
            />

            <GameBoard
              board={board}
              evaluation={evaluation}
              status={status}
              hintedTile={hintedTile}
              signalTraceMode={signalTraceMode}
              onTileInteract={stableTileInteract}
            />

            <div className="mission-strip">
              <span className="mission-strip__hint-text">
                <Zap size={14} color="var(--neon-cyan)" />
                {activeLevel.subtitle}
              </span>
              <span className="mission-strip__keys">
                [T] TRACE · [H] HINT · [R] RESTART · [ESC] PAUSE
              </span>
            </div>

            {status === 'paused' && (
              <PauseMenu
                level={activeLevel}
                remainingSeconds={remainingSeconds}
                moves={moves}
                liveScore={liveScore}
                dailyMeta={dailyMeta}
                modeContext={pauseModeContext}
                onResume={() => {
                  soundEngine.playClick();
                  setStatus('playing');
                }}
                onRestart={handleRestartActive}
                onOpenSettings={() => {
                  soundEngine.playClick();
                  setSettingsReturnScreen('game');
                  setScreen('settings');
                }}
                onLevelSelect={() => {
                  soundEngine.playClick();
                  clearPendingTimers();
                  setScreen(
                    gameMode === 'daily'
                      ? 'daily'
                      : gameMode === 'endless'
                        ? 'endless'
                        : gameMode === 'timeAttack'
                          ? 'timeAttack'
                          : 'levels'
                  );
                }}
                onMainMenu={() => {
                  soundEngine.playClick();
                  clearPendingTimers();
                  setScreen('menu');
                }}
              />
            )}

            {/* Campaign & Daily Result Modal */}
            {(gameMode === 'campaign' || gameMode === 'daily') &&
              (status === 'won' || status === 'failed') &&
              showResultModal && (
                <WinScreen
                  mode={status}
                  level={activeLevel}
                  hasNextLevel={gameMode === 'campaign' && campaignLevel.id < LEVELS.length}
                  nextLevelUnlocked={Boolean(nextLevelStatus?.unlocked)}
                  nextLevelRequiredStars={nextLevelStatus?.requiredStars ?? 0}
                  nextLevelStarsNeeded={nextLevelStatus?.starsNeeded ?? 0}
                  dailyMeta={dailyMeta}
                  moves={moves}
                  elapsedSeconds={elapsedSeconds}
                  scoreBreakdown={scoreBreakdown}
                  failureReason={failureReason}
                  onNextLevel={() => {
                    if (gameMode !== 'campaign' || !nextLevelStatus?.unlocked) return;
                    soundEngine.playClick();
                    startLevel(campaignLevel.id + 1);
                  }}
                  onWatchReplay={
                    status === 'won' && lastSavedReplayIdRef.current
                      ? () => {
                          soundEngine.playClick();
                          clearPendingTimers();
                          setActiveReplayId(lastSavedReplayIdRef.current);
                          setScreen('replays');
                        }
                      : undefined
                  }
                  onRetry={handleRestartActive}
                  onLevelSelect={() => {
                    soundEngine.playClick();
                    clearPendingTimers();
                    setScreen(gameMode === 'daily' ? 'daily' : 'levels');
                  }}
                  onMainMenu={() => {
                    soundEngine.playClick();
                    clearPendingTimers();
                    setScreen('menu');
                  }}
                />
              )}

            {/* Endless Stage Clear Modal */}
            {gameMode === 'endless' &&
              status === 'won' &&
              showResultModal &&
              endlessStageBreakdown && (
                <ArcadeResultModal
                  kind="endless_stage_clear"
                  stageNumber={endlessStagePuzzle.stageNumber}
                  tier={endlessStagePuzzle.tier}
                  stageBreakdown={endlessStageBreakdown}
                  cumulativeScore={endlessRunScore}
                  totalMoves={endlessTotalMoves}
                  totalTime={endlessTotalTime}
                  onContinueNext={() => {
                    soundEngine.playClick();
                    advanceEndlessStage();
                  }}
                  onEndRun={() => {
                    soundEngine.playClick();
                    finishEndlessRun(
                      `Run banked cleanly after Stage ${endlessStagePuzzle.stageNumber}.`,
                      endlessCleared,
                      endlessRunScore,
                      endlessTotalMoves,
                      endlessTotalTime
                    );
                  }}
                />
              )}

            {/* Endless Run Complete Modal */}
            {gameMode === 'endless' &&
              status === 'failed' &&
              showResultModal &&
              endlessRunOverInfo && (
                <ArcadeResultModal
                  kind="endless_run_over"
                  levelsCleared={endlessCleared}
                  runScore={endlessRunScore}
                  totalMoves={endlessTotalMoves}
                  totalTime={endlessTotalTime}
                  seed={endlessSeed}
                  isNewRecord={endlessRunOverInfo.isNewRecord}
                  reason={endlessRunOverInfo.reason}
                  onNewRun={() => {
                    soundEngine.playClick();
                    startEndlessRun(generateRunSeed());
                  }}
                  onHub={() => {
                    soundEngine.playClick();
                    clearPendingTimers();
                    setScreen('endless');
                  }}
                  onHome={() => {
                    soundEngine.playClick();
                    clearPendingTimers();
                    setScreen('menu');
                  }}
                />
              )}

            {/* Time Attack Gauntlet Result Modal */}
            {gameMode === 'timeAttack' &&
              (status === 'won' || status === 'failed') &&
              showResultModal &&
              taResultInfo && (
                <ArcadeResultModal
                  kind="time_attack_result"
                  setName={taSetDef.name}
                  won={taResultInfo.won}
                  puzzlesCleared={taResultInfo.puzzlesCleared}
                  totalPuzzles={taPuzzles.length}
                  elapsedSeconds={elapsedSeconds}
                  totalMoves={taTotalMoves + (taResultInfo.won ? 0 : moves)}
                  breakdown={taResultInfo.breakdown}
                  isNewBest={taResultInfo.isNewBest}
                  failureLabel={taResultInfo.failureLabel}
                  onRestart={() => {
                    soundEngine.playClick();
                    startTimeAttackSet(taSetId);
                  }}
                  onHub={() => {
                    soundEngine.playClick();
                    clearPendingTimers();
                    setScreen('timeAttack');
                  }}
                  onHome={() => {
                    soundEngine.playClick();
                    clearPendingTimers();
                    setScreen('menu');
                  }}
                />
              )}
          </div>
        )}
        </ScreenErrorBoundary>
      </main>
    </>
  );
};

export default App;
