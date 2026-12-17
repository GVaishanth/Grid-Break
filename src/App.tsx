import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { CircuitForge } from './components/CircuitForge';
import { CyberBackground } from './components/CyberBackground';
import { DailyChallenge } from './components/DailyChallenge';
import { GameBoard } from './components/GameBoard';
import { GameHUD } from './components/GameHUD';
import { HowToPlay } from './components/HowToPlay';
import { LevelSelector } from './components/LevelSelector';
import { LoadingScreen } from './components/LoadingScreen';
import { MainMenu } from './components/MainMenu';
import { PauseMenu } from './components/PauseMenu';
import { ReplayViewer } from './components/ReplayViewer';
import { Settings } from './components/Settings';
import { WinScreen } from './components/WinScreen';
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
  CustomPuzzleRecord,
  DailyAttemptMode,
  FailureReason,
  GameMode,
  GameStatus,
  LevelConfig,
  ReplayAction,
  ReplayRecord,
  SaveData,
  ScoreBreakdown,
  Screen,
  SettingsState,
  TileBlueprint,
  TileState,
} from './game/types';

const INITIAL_HINTS = 3;

export const App: React.FC = () => {
  const [hasBooted, setHasBooted] = useState(false);
  const [saveData, setSaveData] = useState<SaveData>(() => loadSaveData());
  const [customPuzzles, setCustomPuzzles] = useState<CustomPuzzleRecord[]>(() =>
    loadCustomPuzzles()
  );
  const [replays, setReplays] = useState<ReplayRecord[]>(() => loadReplays());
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

  const [currentLevelId, setCurrentLevelId] = useState<number>(1);
  const campaignLevel = useMemo(
    () => getLevelById(currentLevelId) ?? LEVELS[0],
    [currentLevelId]
  );
  const activeLevel: LevelConfig = gameMode === 'daily' ? dailyPuzzle : campaignLevel;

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

  // Deterministic replay action log refs (never mutates level configs)
  const sessionActionsRef = useRef<ReplayAction[]>([]);
  const sessionStartMsRef = useRef<number>(Date.now());
  const sessionInitialGridRef = useRef<TileBlueprint[][]>(cloneGrid(LEVELS[0].initialGrid));
  const lastSavedReplayIdRef = useRef<string | null>(null);

  const handleLoadingComplete = useCallback((loadedSave: SaveData) => {
    setSaveData(loadedSave);
    setHasBooted(true);
    setScreen('menu');
  }, []);

  // Tick UTC daily countdown once per second and detect UTC midnight rollover
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      const key = getUtcDateKey(now);
      setTodayUtcKey((prev) => (prev === key ? prev : key));
      setMsUntilNextDaily(getMsUntilNextDailyUtc(now));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Sync settings with DOM and Web Audio engine
  useEffect(() => {
    document.documentElement.setAttribute(
      'data-animations',
      saveData.settings.animationsEnabled ? 'on' : 'off'
    );
    soundEngine.setSoundEnabled(saveData.settings.soundEnabled);
    soundEngine.setMusicEnabled(saveData.settings.musicEnabled);
  }, [saveData.settings]);

  // Persist SaveData to LocalStorage once booted
  useEffect(() => {
    if (!hasBooted) return;
    persistSaveData(saveData);
  }, [saveData, hasBooted]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (winModalTimerRef.current !== null) {
        window.clearTimeout(winModalTimerRef.current);
      }
      if (hintClearTimerRef.current !== null) {
        window.clearTimeout(hintClearTimerRef.current);
      }
      soundEngine.stopMusic();
    };
  }, []);

  const evaluation = useMemo(() => evaluateCircuit(board), [board]);
  const remainingSeconds = Math.max(0, activeLevel.timeLimit - elapsedSeconds);

  const liveScore = useMemo(() => {
    if (status === 'won' && scoreBreakdown) {
      return scoreBreakdown.totalScore;
    }
    return calculateScore(activeLevel, moves, elapsedSeconds, hintsUsed).totalScore;
  }, [activeLevel, moves, elapsedSeconds, hintsUsed, status, scoreBreakdown]);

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

  const handleRestartActive = useCallback(() => {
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
  }, [gameMode, dailyAttemptMode, status, startDailyChallenge, startLevel, campaignLevel.id]);

  const triggerVictory = useCallback(
    (
      finalMoves: number,
      finalElapsed: number,
      finalHintsUsed: number,
      finalEval?: ReturnType<typeof evaluateCircuit>
    ) => {
      const breakdown = calculateScore(
        activeLevel,
        finalMoves,
        finalElapsed,
        finalHintsUsed
      );
      setStatus('won');
      setScoreBreakdown(breakdown);
      soundEngine.playWin();

      // Append terminal 'complete' action and persist deterministic ReplayRecord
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
      campaignLevel.id,
      dailyAttemptMode,
      dailyPuzzle.challengeNumber,
      dailyPuzzle.dateKey,
      gameMode,
      saveData.settings.animationsEnabled,
    ]
  );

  const triggerFailure = useCallback(
    (reason: FailureReason) => {
      setStatus('failed');
      setFailureReason(reason);
      soundEngine.playFail();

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
    [dailyAttemptMode, dailyPuzzle.challengeNumber, dailyPuzzle.dateKey, gameMode]
  );

  // Pure 1-second level timer (no side effects inside state updater)
  useEffect(() => {
    if (screen !== 'game' || status !== 'playing') {
      return;
    }

    const intervalId = window.setInterval(() => {
      setElapsedSeconds((prev) => Math.min(activeLevel.timeLimit, prev + 1));
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [screen, status, activeLevel.timeLimit]);

  // Dedicated timeout effect
  useEffect(() => {
    if (screen === 'game' && status === 'playing' && elapsedSeconds >= activeLevel.timeLimit) {
      triggerFailure('timeout');
    }
  }, [screen, status, elapsedSeconds, activeLevel.timeLimit, triggerFailure]);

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

      if (evalResult.isWon) {
        triggerVictory(nextMoves, elapsedSecondsRef.current, hintsUsed, evalResult);
      } else if (nextMoves >= activeLevel.maxMoves) {
        triggerFailure('moves');
      }
    },
    [
      activeLevel.maxMoves,
      board,
      hintsUsed,
      moves,
      status,
      triggerFailure,
      triggerVictory,
    ]
  );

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

    if (evalResult.isWon) {
      triggerVictory(moves, elapsedSecondsRef.current, nextHintsUsed, evalResult);
    }
  }, [
    activeLevel,
    board,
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
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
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
  const dailyMeta =
    gameMode === 'daily'
      ? { challengeNumber: dailyPuzzle.challengeNumber, attemptMode: dailyAttemptMode }
      : null;

  return (
    <>
      <CyberBackground />

      <main className="app-shell">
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
            settings={saveData.settings}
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
            onCircuitForge={() => {
              soundEngine.playClick();
              setScreen('forge');
            }}
            onReplays={() => {
              soundEngine.playClick();
              setActiveReplayId(replays[0]?.id ?? null);
              setScreen('replays');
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
              onTileInteract={handleTileInteract}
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
                  setScreen(gameMode === 'daily' ? 'daily' : 'levels');
                }}
                onMainMenu={() => {
                  soundEngine.playClick();
                  clearPendingTimers();
                  setScreen('menu');
                }}
              />
            )}

            {(status === 'won' || status === 'failed') && showResultModal && (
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
          </div>
        )}
      </main>
    </>
  );
};

export default App;
