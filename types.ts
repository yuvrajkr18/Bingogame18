
export type BingoNumber = number; // 1-25

export interface Cell {
  value: BingoNumber;
  isMarked: boolean;
  isWinningCell: boolean;
}

export interface PlayerColor {
  name: string;
  bg: string;
  text: string;
  border: string;
  chip: string;
}

export interface Player {
  id: string; // PeerID
  name: string;
  color: PlayerColor; // Tailwind color class key (e.g., 'red', 'blue')
  board: Cell[][]; // 5x5 grid
  hasBingo: boolean; // True only when 5 lines are completed
  linesCompleted: number; // 0 to 5+
  score: number;
}

export type GameStatus = 'SETUP' | 'LOBBY' | 'PLAYING' | 'GAME_OVER';
export type BotDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface GameState {
  status: GameStatus;
  roomCode: string;
  players: Player[];
  drawnNumbers: BingoNumber[]; // Numbers that have been selected
  currentBall: BingoNumber | null; // The last number selected
  turnIndex: number; // Index of the player whose turn it is
  winners: Player[];
  difficulty?: BotDifficulty; // For single player mode
}

// Network Message Types
export type NetworkMessage = 
  | { type: 'JOIN_REQUEST'; name: string; boardNumbers?: number[][] }
  | { type: 'STATE_UPDATE'; state: GameState }
  | { type: 'SELECT_NUMBER'; playerId: string; number: number };


export const PLAYER_COLORS: PlayerColor[] = [
  { name: 'Red', bg: 'bg-red-500', text: 'text-red-600', border: 'border-red-700', chip: 'bg-red-500' },
  { name: 'Blue', bg: 'bg-blue-500', text: 'text-blue-600', border: 'border-blue-700', chip: 'bg-blue-500' },
  { name: 'Green', bg: 'bg-green-500', text: 'text-green-600', border: 'border-green-700', chip: 'bg-green-500' },
  { name: 'Purple', bg: 'bg-purple-500', text: 'text-purple-600', border: 'border-purple-700', chip: 'bg-purple-500' },
];
