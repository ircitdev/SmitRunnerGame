/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { GameEngine, GameState } from './gameEngine';
import { Shield, Wifi, Trophy, Play, RotateCcw } from 'lucide-react';

interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  date: string;
}

const STORAGE_KEY = 'fiber_dash_leaderboard';
const NAME_KEY = 'fiber_dash_player_name';

function loadLeaderboard(): LeaderboardEntry[] {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    return [];
  }
}

function saveLeaderboard(entries: LeaderboardEntry[]) {
  try {
    const sorted = [...entries].sort((a, b) => b.score - a.score).slice(0, 10);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
  } catch (e) {
    console.error('Failed to save leaderboard', e);
  }
}

function formatScore(score: number): string {
  if (score >= 1000) {
    return (score / 1000).toFixed(1) + ' Гб/с';
  }
  return Math.floor(score) + ' Мб/с';
}

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  
  const [gameState, setGameState] = useState<GameState>('menu');
  const [score, setScore] = useState(0);
  const [multiplier, setMultiplier] = useState(1);
  const [finalScore, setFinalScore] = useState(0);
  
  const [shieldActive, setShieldActive] = useState(false);
  const [multiplierActive, setMultiplierActive] = useState(false);
  
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [playerName, setPlayerName] = useState('');
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [currentRunId, setCurrentRunId] = useState('');

  useEffect(() => {
    setLeaderboard(loadLeaderboard());
    const savedName = localStorage.getItem(NAME_KEY);
    if (savedName) setPlayerName(savedName);
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    
    const engine = new GameEngine(containerRef.current, {
      onScoreUpdate: (s, m) => {
        setScore(s);
        if (m !== undefined) setMultiplier(m);
      },
      onGameOver: (s) => {
        setFinalScore(s);
        setGameState('gameover');
        setHasSubmitted(false);
        setCurrentRunId(Math.random().toString(36).substring(2, 9));
      },
      onShieldStatus: setShieldActive,
      onMultiplierStatus: setMultiplierActive
    });
    
    engineRef.current = engine;
    
    return () => {
      engine.destroy();
    };
  }, []);

  const startGame = () => {
    if (engineRef.current) {
      engineRef.current.startGame();
      setGameState('playing');
      setScore(0);
      setMultiplier(1);
    }
  };

  const handleScoreSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim() || hasSubmitted) return;
    
    localStorage.setItem(NAME_KEY, playerName.trim());
    
    const newEntry: LeaderboardEntry = {
      id: currentRunId,
      name: playerName.trim(),
      score: finalScore,
      date: new Date().toISOString()
    };
    
    const newLeaderboard = [...leaderboard, newEntry].sort((a, b) => b.score - a.score).slice(0, 10);
    setLeaderboard(newLeaderboard);
    saveLeaderboard(newLeaderboard);
    setHasSubmitted(true);
  };

  const getRank = () => {
    const allScores = [...leaderboard, { score: finalScore, id: 'temp', name: '', date: '' }].sort((a, b) => b.score - a.score);
    const rank = allScores.findIndex(s => s.score === finalScore) + 1;
    return rank;
  };

  const bestScore = leaderboard.length > 0 ? leaderboard[0].score : 0;

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#050a0f] font-sans text-white select-none touch-none">
      {/* Game Container */}
      <div ref={containerRef} className="absolute inset-0" />
      
      {/* HUD */}
      {gameState === 'playing' && (
        <div className="absolute top-0 left-0 w-full p-6 flex justify-between items-start pointer-events-none z-10">
          <div className="bg-[#0a141e]/70 backdrop-blur-md px-4 py-2 rounded-2xl border border-[#00ffcc]/20 shadow-[0_4px_20px_rgba(0,0,0,0.4)] min-w-[100px]">
            <div className="text-[9px] text-[#aaa] uppercase font-bold tracking-[1.5px] mb-0.5">Скорость</div>
            <div className="text-lg font-black text-[#00ffcc] drop-shadow-[0_0_10px_rgba(0,255,204,0.5)]">
              {formatScore(score)}
            </div>
          </div>
          
          <div className="flex flex-col items-end gap-2">
            <div className="bg-[#0a141e]/70 backdrop-blur-md px-4 py-2 rounded-2xl border border-[#00ffcc]/20 shadow-[0_4px_20px_rgba(0,0,0,0.4)] min-w-[100px] text-right">
              <div className="text-[9px] text-[#aaa] uppercase font-bold tracking-[1.5px] mb-0.5">Множитель</div>
              <div className="text-lg font-black text-[#00ffcc] drop-shadow-[0_0_10px_rgba(0,255,204,0.5)]">
                x{multiplier.toFixed(1)}
              </div>
            </div>
            
            <div className="flex gap-2 mt-2">
              {shieldActive && (
                <div className="p-2 bg-blue-500/20 border border-blue-500/50 rounded-full backdrop-blur-md animate-pulse">
                  <Shield className="w-5 h-5 text-blue-400" />
                </div>
              )}
              {multiplierActive && (
                <div className="p-2 bg-yellow-500/20 border border-yellow-500/50 rounded-full backdrop-blur-md animate-pulse">
                  <Wifi className="w-5 h-5 text-yellow-400" />
                </div>
              )}
            </div>
          </div>
          
          {/* Progress Bar */}
          <div className="absolute top-8 left-1/2 -translate-x-1/2 w-[140px] h-1 bg-white/10 rounded-full overflow-hidden">
            <div 
              className="h-full bg-[#00ffcc] shadow-[0_0_8px_#00ffcc] transition-all duration-300"
              style={{ width: `${(score % 2000) / 20}%` }}
            />
          </div>
        </div>
      )}
      
      {/* Main Menu */}
      {gameState === 'menu' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_center,#102030_0%,#050a0f_100%)] z-20">
          <div className="w-[90%] max-w-[380px] h-[80vh] bg-[#0d151d] rounded-[40px] relative flex flex-col items-center p-8 shadow-[0_0_50px_rgba(0,255,204,0.15)] border border-[#00ffcc]/10 overflow-hidden">
            
            <div className="w-[70px] h-[70px] bg-gradient-to-br from-[#00ffcc] to-[#00aaff] rounded-[18px] flex justify-center items-center text-[#050a0f] text-4xl font-black mb-5 shadow-[0_0_20px_rgba(0,255,204,0.4)]">
              С
            </div>
            
            <h1 className="text-white text-3xl m-0 font-extrabold tracking-tight">Смит:</h1>
            <div className="text-[#00ffcc] text-lg font-semibold mb-6 opacity-90">Оптоволоконный Бег</div>
            
            <div className="w-[140px] h-[140px] relative mb-8">
              <div className="absolute inset-0 border border-dashed border-[#00ffcc]/30 rounded-full animate-[spin_15s_linear_infinite]" />
              <div className="absolute top-[10%] left-[10%] w-[80%] h-[80%] bg-[#00ffcc]/5 rounded-full flex items-center justify-center">
                <Shield className="w-12 h-12 text-[#00ffcc]" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 w-full mb-auto">
              <div className="bg-white/5 p-4 rounded-2xl text-center border border-white/5">
                <div className="text-[10px] text-[#777] mb-1 font-semibold uppercase">Рекорд</div>
                <div className="text-sm font-extrabold text-white">{formatScore(bestScore)}</div>
              </div>
              <div className="bg-white/5 p-4 rounded-2xl text-center border border-white/5">
                <div className="text-[10px] text-[#777] mb-1 font-semibold uppercase">Ранг</div>
                <div className="text-sm font-extrabold text-white">#{leaderboard.length > 0 ? '1' : '-'}</div>
              </div>
            </div>
            
            <button 
              onClick={startGame}
              className="w-full py-4 bg-[#00ffcc] text-[#050a0f] font-extrabold text-lg rounded-2xl cursor-pointer shadow-[0_4px_0_#00ccaa] active:translate-y-[2px] active:shadow-[0_2px_0_#00ccaa] transition-all uppercase mt-6"
            >
              Играть
            </button>
            
            <div className="absolute bottom-4 text-white/40 text-xs text-center w-full pointer-events-none">
              Свайп вверх или Пробел для прыжка
            </div>
          </div>
        </div>
      )}
      
      {/* Game Over & Leaderboard */}
      {gameState === 'gameover' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_center,#102030_0%,#050a0f_100%)] z-20">
          <div className="w-[90%] max-w-[380px] h-[80vh] bg-[#0d151d] rounded-[40px] relative flex flex-col items-center p-8 shadow-[0_0_50px_rgba(0,255,204,0.15)] border border-[#00ffcc]/10 overflow-hidden">
            
            <h1 className="text-center text-[#ff3366] text-2xl font-black mb-4 drop-shadow-[0_0_10px_rgba(255,51,102,0.3)] uppercase">
              Система Сбоит
            </h1>
            
            <div className="text-center mb-6">
              <div className="text-4xl font-black text-white">{formatScore(finalScore).split(' ')[0]}</div>
              <div className="text-sm font-bold text-[#00ffcc]">{formatScore(finalScore).split(' ')[1]} загружено</div>
            </div>
            
            {!hasSubmitted ? (
              <div className="w-full mb-4 bg-white/5 p-4 rounded-2xl border border-white/10">
                <div className="text-center mb-3">
                  <span className="text-[#777] text-[10px] uppercase font-semibold">Потенциальный ранг</span>
                  <div className="text-xl font-bold text-[#00ffcc]">#{getRank()}</div>
                </div>
                
                <form onSubmit={handleScoreSubmit} className="flex flex-col gap-2">
                  <input
                    type="text"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="Ваше имя"
                    maxLength={15}
                    className="w-full px-4 py-3 bg-black/50 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#00ffcc] transition-colors text-center font-medium"
                    required
                  />
                  <button 
                    type="submit"
                    className="w-full py-3 bg-[#00ffcc] text-[#050a0f] font-bold rounded-xl hover:bg-[#00ccaa] transition-colors"
                  >
                    Сохранить
                  </button>
                </form>
              </div>
            ) : (
              <div className="w-full mb-4 bg-[#00ffcc]/20 border border-[#00ffcc]/50 p-3 rounded-2xl text-center text-[#00ffcc] font-medium text-sm">
                Результат сохранен!
              </div>
            )}
            
            <div className="w-full flex-grow overflow-y-auto pr-2 custom-scrollbar">
              <div className="text-xs text-[#777] font-semibold uppercase mb-2 text-center">Таблица Лидеров</div>
              
              {leaderboard.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {leaderboard.map((entry, index) => (
                    <div 
                      key={entry.id} 
                      className={`flex items-center p-2.5 rounded-xl border-b border-white/5 ${entry.id === currentRunId ? 'bg-[#00ffcc]/10 border-[#00ffcc]/30' : ''}`}
                    >
                      <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold mr-3 ${index < 3 ? 'bg-[#00ffcc] text-black' : 'bg-[#222] text-[#888]'}`}>
                        {index + 1}
                      </div>
                      <div className="flex-grow text-[13px] text-[#ccc] truncate">{entry.name}</div>
                      <div className="font-extrabold text-white text-[13px]">{formatScore(entry.score)}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center text-gray-500 py-4 text-sm">Пока нет результатов</div>
              )}
            </div>
            
            <button 
              onClick={startGame}
              className="w-full py-4 bg-[#00ffcc] text-[#050a0f] font-extrabold text-lg rounded-2xl cursor-pointer shadow-[0_4px_0_#00ccaa] active:translate-y-[2px] active:shadow-[0_2px_0_#00ccaa] transition-all uppercase mt-4 shrink-0"
            >
              Повторить
            </button>
          </div>
        </div>
      )}
      
      <style dangerouslySetInnerHTML={{__html: `
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: rgba(255,255,255,0.05); border-radius: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(0,255,204,0.3); border-radius: 4px; }
      `}} />
    </div>
  );
}

