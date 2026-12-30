import React, { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { tileKey } from '../game/circuit';
import type { CircuitEvaluation, GameStatus, TileState } from '../game/types';
import { Tile } from './Tile';

interface GameBoardProps {
  board: TileState[][];
  evaluation: CircuitEvaluation;
  status: GameStatus;
  hintedTile: { row: number; col: number } | null;
  signalTraceMode?: boolean;
  onTileInteract: (row: number, col: number) => void;
}

export const GameBoard: React.FC<GameBoardProps> = React.memo(
  ({
    board,
    evaluation,
    status,
    hintedTile,
    signalTraceMode = false,
    onTileInteract,
  }) => {
    const winningSet = useMemo(() => new Set(evaluation.winningPath), [evaluation.winningPath]);
    const boardDisabled = status !== 'playing';
    const hasFault = evaluation.circuitStatus !== 'stable';

  const frameClass = [
    'board-frame',
    status === 'won' ? 'board-frame--won' : '',
    status === 'failed' || hasFault ? 'board-frame--failed' : '',
    signalTraceMode ? 'board-frame--trace' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="board-wrapper">
      <div className={frameClass}>
        <div className="board-grid" role="grid" aria-label="7 by 7 circuit grid">
          {board.map((row) =>
            row.map((tile) => {
              const key = tileKey(tile.row, tile.col);
              const energized = evaluation.energized.has(key);
              const depth = evaluation.energizedDepth.get(key) ?? 0;
              const isWinningPath = evaluation.isWon && winningSet.has(key);
              const isHinted =
                hintedTile !== null &&
                hintedTile.row === tile.row &&
                hintedTile.col === tile.col;

              return (
                <Tile
                  key={key}
                  tile={tile}
                  energized={energized}
                  energizedDepth={depth}
                  isWinningPath={isWinningPath}
                  isAndActive={evaluation.andActiveRoutes.has(key)}
                  isHinted={isHinted}
                  disabled={boardDisabled}
                  signalState={evaluation.tileSignals.get(key) ?? 'off'}
                  portInputs={evaluation.portInputs.get(key)}
                  portOutputs={evaluation.portOutputs.get(key)}
                  blockedPorts={evaluation.trace.blockedPorts.get(key)}
                  capacitorState={evaluation.capacitorCharges.get(key)}
                  teleporterRole={evaluation.trace.teleporterRoles.get(key)}
                  isFaulty={evaluation.faultyTiles.has(key)}
                  signalTraceMode={signalTraceMode}
                  onInteract={onTileInteract}
                />
              );
            })
          )}
        </div>
      </div>

      {hasFault && evaluation.invalidReason && (
        <div className="circuit-fault-banner" role="alert">
          <AlertTriangle size={15} color="#FF3B6B" />
          <span>{evaluation.invalidReason}</span>
        </div>
      )}
    </div>
  );
  }
);

GameBoard.displayName = 'GameBoard';
