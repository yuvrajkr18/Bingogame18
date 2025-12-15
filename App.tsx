
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { GameState, Player, PLAYER_COLORS, NetworkMessage, BotDifficulty } from './types';
import { MAX_NUMBER, SFX_WIN, SFX_POP, SFX_LOSS, SFX_CLICK } from './constants';
import { generateBoard, checkForBingo, getBotMove, createBoardFromNumbers } from './utils/gameEngine';
import GameSetup from './components/GameSetup';
import Board3D from './components/Board3D';
import BallCaller from './components/BallCaller'; 
import WinnerModal from './components/WinnerModal';
import { playSfx, initializeAudioContext, setMusicEnabled, setSfxEnabled, getAudioState } from './utils/audio';
import { Volume2, VolumeX, Music, Music2 } from 'lucide-react'; // Import icons

// Declare PeerJS globally since we load it via script tag
declare const Peer: any;

const BOT_ID = 'BOT-3000';

const App: React.FC = () => {
  // --- Network State ---
  const [myPeerId, setMyPeerId] = useState<string>('');
  const [hostPeerId, setHostPeerId] = useState<string>('');
  const [isHost, setIsHost] = useState<boolean>(false);
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  
  // --- Audio State ---
  const [audioSettings, setAudioSettings] = useState({ music: true, sfx: true });

  // Refs for peer/connections
  const peerRef = useRef<any>(null);
  const connectionsRef = useRef<any[]>([]); 
  const hostConnRef = useRef<any>(null);    

  // --- Game State ---
  const [gameState, setGameState] = useState<GameState>({
    status: 'SETUP',
    roomCode: '',
    players: [],
    drawnNumbers: [],
    currentBall: null,
    turnIndex: 0,
    winners: []
  });

  // --- Global Audio Initialization & Click Listener ---
  useEffect(() => {
    // 1. Initialize Audio Context on first interaction to bypass autoplay policy
    const handleInteraction = (e: Event) => {
      // Initialize music/audio context
      initializeAudioContext();
      
      // 2. Global Click Sound Logic (Only for clicks)
      if (e.type === 'click') {
        const target = e.target as HTMLElement;
        const clickable = target.closest('button, a, input, [role="button"]');
        
        if (clickable) {
          playSfx(SFX_CLICK);
        }
      }
    };

    window.addEventListener('click', handleInteraction);
    window.addEventListener('touchstart', handleInteraction);
    window.addEventListener('keydown', handleInteraction);

    return () => {
      window.removeEventListener('click', handleInteraction);
      window.removeEventListener('touchstart', handleInteraction);
      window.removeEventListener('keydown', handleInteraction);
    };
  }, []);

  const toggleMusic = () => {
    const newState = !audioSettings.music;
    setMusicEnabled(newState);
    setAudioSettings(prev => ({ ...prev, music: newState }));
  };

  const toggleSfx = () => {
    const newState = !audioSettings.sfx;
    setSfxEnabled(newState);
    setAudioSettings(prev => ({ ...prev, sfx: newState }));
  };


  // Sound Effects
  useEffect(() => {
    if (gameState.status === 'GAME_OVER') {
      const isWinner = gameState.winners.some(p => p.id === myPeerId);
      if (isWinner) {
        playSfx(SFX_WIN);
      } else {
        playSfx(SFX_LOSS);
      }
    } else if (gameState.currentBall) {
      playSfx(SFX_POP);
    }
  }, [gameState.status, gameState.currentBall, gameState.winners, myPeerId]);

  // --- Bot Logic (Turn Based) ---
  useEffect(() => {
    if (gameState.status === 'PLAYING' && isHost) {
      const currentPlayer = gameState.players[gameState.turnIndex];
      
      if (currentPlayer && currentPlayer.id === BOT_ID) {
        // It's the bot's turn to pick a number
        const timer = setTimeout(() => {
          
          const pick = getBotMove(gameState, BOT_ID, gameState.difficulty);
          
          if (pick > 0) {
            handleHostReceivedData({
              type: 'SELECT_NUMBER',
              playerId: BOT_ID,
              number: pick
            }, BOT_ID);
          }
        }, 1200); // Wait 1.2s to simulate thinking

        return () => clearTimeout(timer);
      }
    }
  }, [gameState.turnIndex, gameState.status, isHost, gameState.drawnNumbers, gameState.difficulty]);

  // --- Network Logic ---

  const broadcastState = (newState: GameState) => {
    connectionsRef.current.forEach(conn => {
      if (conn.open) {
        conn.send({ type: 'STATE_UPDATE', state: newState });
      }
    });
  };

  const sendToHost = (msg: NetworkMessage) => {
    if (hostConnRef.current && hostConnRef.current.open) {
      hostConnRef.current.send(msg);
    }
  };

  const initializeHost = (playerName: string, customBoard?: number[][]) => {
    setIsConnecting(true);
    const code = Math.random().toString(36).substring(2, 6).toUpperCase();
    const fullPeerId = `bingo3d-${code}`;

    const peer = new Peer(fullPeerId);
    peerRef.current = peer;

    peer.on('open', (id: string) => {
      setIsHost(true);
      setMyPeerId(id);
      setIsConnecting(false);
      
      const initialPlayer: Player = {
        id: id,
        name: playerName,
        color: PLAYER_COLORS[0],
        board: customBoard ? createBoardFromNumbers(customBoard) : generateBoard(),
        hasBingo: false,
        linesCompleted: 0,
        score: 0
      };

      setGameState({
        status: 'LOBBY',
        roomCode: code,
        players: [initialPlayer],
        drawnNumbers: [],
        currentBall: null,
        turnIndex: 0,
        winners: []
      });
    });

    peer.on('error', (err: any) => {
      console.error(err);
      setConnectionError("Could not create room. Try again.");
      setIsConnecting(false);
    });

    peer.on('connection', (conn: any) => {
      connectionsRef.current.push(conn);
      conn.on('data', (data: NetworkMessage) => {
        handleHostReceivedData(data, conn.peer);
      });
    });
  };

  const startComputerGame = (playerName: string, difficulty: BotDifficulty, customBoard?: number[][]) => {
    setIsHost(true);
    const localId = `player-${Math.random().toString(36).substr(2, 5)}`;
    setMyPeerId(localId);

    const humanPlayer: Player = {
      id: localId,
      name: playerName,
      color: PLAYER_COLORS[0],
      board: customBoard ? createBoardFromNumbers(customBoard) : generateBoard(),
      hasBingo: false,
      linesCompleted: 0,
      score: 0
    };

    const botPlayer: Player = {
      id: BOT_ID,
      name: `Bot (${difficulty})`,
      color: PLAYER_COLORS[1],
      board: generateBoard(),
      hasBingo: false,
      linesCompleted: 0,
      score: 0
    };

    setGameState({
      status: 'PLAYING',
      roomCode: 'LOCAL',
      players: [humanPlayer, botPlayer],
      drawnNumbers: [],
      currentBall: null,
      turnIndex: 0, // Human starts
      winners: [],
      difficulty: difficulty
    });
  };

  const joinGame = (code: string, playerName: string, customBoard?: number[][]) => {
    setIsConnecting(true);
    setConnectionError(null);
    const peer = new Peer();
    peerRef.current = peer;

    peer.on('open', (id: string) => {
      setMyPeerId(id);
      const hostId = `bingo3d-${code}`;
      const conn = peer.connect(hostId);
      
      conn.on('open', () => {
        setIsConnecting(false);
        hostConnRef.current = conn;
        setHostPeerId(hostId);
        // Send join request along with custom board if present
        sendToHost({ 
          type: 'JOIN_REQUEST', 
          name: playerName,
          boardNumbers: customBoard 
        });
      });

      conn.on('data', (data: NetworkMessage) => {
        if (data.type === 'STATE_UPDATE') {
          setGameState(data.state);
        }
      });

      conn.on('error', () => setConnectionError("Connection lost."));
    });

    peer.on('error', () => {
      setIsConnecting(false);
      setConnectionError("Room not found or network error.");
    });
  };

  // --- Host Logic: Processing Game Rules ---

  const handleHostReceivedData = (data: NetworkMessage, senderPeerId: string) => {
    setGameState(prevState => {
      let newState = { ...prevState };

      // 1. Join Request
      if (data.type === 'JOIN_REQUEST') {
        if (newState.status !== 'LOBBY') return prevState;
        if (newState.players.some(p => p.id === senderPeerId)) return prevState;
        if (newState.players.length >= 4) return prevState;

        // Use custom board if provided, else generate random
        const board = data.boardNumbers ? createBoardFromNumbers(data.boardNumbers) : generateBoard();

        const newPlayer: Player = {
          id: senderPeerId,
          name: data.name,
          color: PLAYER_COLORS[newState.players.length % PLAYER_COLORS.length],
          board: board,
          hasBingo: false,
          linesCompleted: 0,
          score: 0
        };
        newState.players = [...newState.players, newPlayer];
      }

      // 2. Select Number (Turn Action)
      if (data.type === 'SELECT_NUMBER') {
        if (newState.status !== 'PLAYING') return prevState;
        
        // Validation: Must be sender's turn
        const currentPlayer = newState.players[newState.turnIndex];
        if (currentPlayer.id !== senderPeerId) return prevState;

        // Validation: Number must not be picked yet
        const number = data.number;
        if (newState.drawnNumbers.includes(number)) return prevState;

        // EXECUTE MOVE
        // Add to global drawn list
        newState.drawnNumbers = [...newState.drawnNumbers, number];
        newState.currentBall = number;

        // Mark this number on ALL players' boards
        newState.players = newState.players.map(p => {
          // Create deep copy of board
          const newBoard = p.board.map(row => row.map(cell => ({...cell})));
          
          // Find and mark the number
          let marked = false;
          for(let r=0; r<5; r++) {
            for(let c=0; c<5; c++) {
              if (newBoard[r][c].value === number) {
                newBoard[r][c].isMarked = true;
                marked = true;
              }
            }
          }
          
          let linesCompleted = p.linesCompleted;
          let hasBingo = p.hasBingo;

          // Recalculate lines and check for Bingo
          if (marked) {
             const result = checkForBingo(newBoard);
             linesCompleted = result.linesFound;
             
             // Mark winning cells for visual feedback (gold highlight)
             // Note: We highlight ALL cells that are part of ANY completed line
             result.winningCells.forEach(({r,c}) => newBoard[r][c].isWinningCell = true);
             
             if (result.isWinner) {
               hasBingo = true;
             }
          }

          return { ...p, board: newBoard, hasBingo, linesCompleted };
        });

        // Check for Winners (5 lines)
        const winners = newState.players.filter(p => p.hasBingo);
        if (winners.length > 0) {
          newState.status = 'GAME_OVER';
          newState.winners = winners;
        } else {
          // Next Turn
          newState.turnIndex = (newState.turnIndex + 1) % newState.players.length;
        }
      }

      broadcastState(newState);
      return newState;
    });
  };

  // --- User Interactions ---

  const startGameHost = () => {
    if (!isHost) return;
    setGameState(prev => {
      const newState: GameState = { 
        ...prev, 
        status: 'PLAYING',
        turnIndex: 0 // First player starts
      };
      broadcastState(newState);
      return newState;
    });
  };

  const handleBoardClick = (playerId: string, r: number, c: number) => {
    // Only process if it's my turn and game is playing
    if (gameState.status !== 'PLAYING') return;
    if (playerId !== myPeerId) return; // Can't click other boards (handled in Board3D too)

    const player = gameState.players.find(p => p.id === myPeerId);
    if (!player) return;

    // Check strict turn
    const currentPlayer = gameState.players[gameState.turnIndex];
    if (currentPlayer.id !== myPeerId) return; // Not my turn

    const number = player.board[r][c].value;
    
    // Send choice to host (or handle locally if host)
    if (isHost) {
      handleHostReceivedData({ type: 'SELECT_NUMBER', playerId: myPeerId, number }, myPeerId);
    } else {
      sendToHost({ type: 'SELECT_NUMBER', playerId: myPeerId, number });
    }
  };

  const restartGame = () => {
    if (peerRef.current) peerRef.current.destroy();
    setGameState({
      status: 'SETUP',
      roomCode: '',
      players: [],
      drawnNumbers: [],
      currentBall: null,
      turnIndex: 0,
      winners: []
    });
    setMyPeerId('');
    setIsHost(false);
    connectionsRef.current = [];
    hostConnRef.current = null;
  };

  // --- Render ---

  // Floating Audio Controls (Always visible, z-index high)
  const AudioControls = () => (
    <div className="fixed top-4 right-4 z-50 flex items-center gap-2 bg-slate-900/80 backdrop-blur border border-slate-700 p-2 rounded-full shadow-xl">
      <button 
        onClick={toggleMusic}
        className={`p-2 rounded-full transition-colors ${audioSettings.music ? 'text-green-400 bg-green-900/20 hover:bg-green-900/40' : 'text-slate-500 hover:text-slate-300'}`}
        title="Toggle Music"
      >
        {audioSettings.music ? <Music size={20} /> : <Music2 size={20} className="opacity-50" />}
      </button>
      <div className="w-px h-4 bg-slate-700"></div>
      <button 
        onClick={toggleSfx}
        className={`p-2 rounded-full transition-colors ${audioSettings.sfx ? 'text-blue-400 bg-blue-900/20 hover:bg-blue-900/40' : 'text-slate-500 hover:text-slate-300'}`}
        title="Toggle SFX"
      >
        {audioSettings.sfx ? <Volume2 size={20} /> : <VolumeX size={20} className="opacity-50" />}
      </button>
    </div>
  );

  const MainContent = () => {
    if (gameState.status === 'SETUP' || (gameState.status === 'LOBBY' && isHost)) {
      return (
        <GameSetup 
          gameState={gameState}
          onHostGame={initializeHost}
          onJoinGame={joinGame}
          onStartGame={startGameHost}
          onPlayComputer={startComputerGame}
          isConnecting={isConnecting}
          connectionError={connectionError}
        />
      );
    }

    if (gameState.status === 'LOBBY' && !isHost) {
      return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-slate-900 text-white">
          <div className="animate-bounce text-4xl mb-4">🎱</div>
          <h2 className="text-2xl font-bold">Waiting for Host to Start...</h2>
          <div className="mt-4 flex gap-2">
             {gameState.players.map(p => (
               <div key={p.id} className={`w-3 h-3 rounded-full ${p.color.bg}`}></div>
             ))}
          </div>
        </div>
      );
    }

    // Active Player Info
    const activePlayer = gameState.players[gameState.turnIndex];

    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans overflow-x-hidden">
        
        <header className="bg-slate-800 border-b border-slate-700 p-4 flex justify-between items-center z-30 shadow-md">
          <h1 className="text-2xl font-display text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-orange-500">
            Bingo 3D: Strategy
          </h1>
          <div className="flex items-center space-x-4 mr-24 md:mr-0"> 
             {/* mr-24 ensures title doesn't overlap with audio controls on mobile */}
             {gameState.roomCode !== 'LOCAL' && (
               <div className="px-3 py-1 bg-slate-700 rounded-lg text-sm font-mono border border-slate-600 hidden sm:block">
                 ROOM: <span className="text-yellow-400 font-bold">{gameState.roomCode}</span>
               </div>
             )}
             <button onClick={restartGame} className="text-xs text-slate-400 hover:text-white underline">Leave</button>
          </div>
        </header>

        <main className="flex-grow flex flex-col items-center relative">
          
          {/* Status Bar / Turn Indicator */}
          <section className="w-full z-20 sticky top-0">
            {activePlayer && (
              <BallCaller 
                currentTurnPlayer={activePlayer}
                lastNumber={gameState.currentBall}
                drawnCount={gameState.drawnNumbers.length}
              />
            )}
          </section>

          {/* Players Grid */}
          <section className="w-full max-w-6xl p-4 sm:p-8 flex-grow pb-32">
             <div className={`grid gap-8 sm:gap-12 items-start justify-items-center justify-center ${
               gameState.players.length === 2 ? 'grid-cols-1 md:grid-cols-2' : 
               'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
             }`}>
               {gameState.players.map(player => {
                 const isMe = player.id === myPeerId;
                 const isMyTurn = activePlayer?.id === myPeerId;
                 
                 return (
                   <div key={player.id} className="transition-all duration-500 w-full flex flex-col items-center">
                     {/* Consistent Label Height Container */}
                     <div className="h-8 mb-2 flex items-end justify-center w-full">
                        {isMe ? (
                           <span className="text-yellow-400 font-bold text-sm uppercase tracking-widest bg-yellow-900/40 px-3 py-1 rounded-full border border-yellow-500/30 shadow-sm">
                             You
                           </span>
                        ) : (
                           <span className="text-slate-500 font-bold text-xs uppercase tracking-widest py-1">
                             {player.id === BOT_ID ? 'Computer' : 'Opponent'}
                           </span>
                        )}
                     </div>
                     
                     <Board3D 
                       player={player} 
                       onCellClick={handleBoardClick} 
                       isMyBoard={isMe}
                       isMyTurn={isMyTurn}
                       lastCalledNumber={gameState.currentBall}
                     />
                   </div>
                 );
               })}
             </div>
          </section>

          {/* Background Effects */}
          <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
             <div className="absolute top-[30%] left-[-10%] w-[120%] h-[70%] bg-gradient-to-t from-blue-900/10 to-transparent rounded-[100%] blur-3xl"></div>
          </div>
        </main>

        {gameState.status === 'GAME_OVER' && (
          <WinnerModal winners={gameState.winners} onRestart={restartGame} />
        )}
      </div>
    );
  };

  return (
    <>
      <AudioControls />
      <MainContent />
    </>
  );
};

export default App;
