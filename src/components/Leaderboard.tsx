import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Trophy, X } from 'lucide-react';
import { getLeaderboard, LEADERBOARD_LIMIT } from '../game/storage';
import { GAME_MODES, type GameMode } from '../game/types';
import { MATH_LEVELS, MODE_META } from './homeOptions';
import './Leaderboard.css';

const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });
const points = new Intl.NumberFormat('en');
const filters = ['all', ...GAME_MODES] as const;

export function Leaderboard() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [scores, setScores] = useState(getLeaderboard);
  const [filter, setFilter] = useState<GameMode | 'all'>('all');
  const rows = filter === 'all' ? scores.slice(0, LEADERBOARD_LIMIT) : scores.filter(s => s.mode === filter);

  useEffect(() => {
    const refresh = () => setScores(getLeaderboard());
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);

  return (
    <>
      <button
        type="button"
        className="leader-strip"
        data-testid="leaderboard-open"
        aria-haspopup="dialog"
        aria-controls="leaderboard"
        onClick={() => {
          setFilter('all');
          dialog.current?.showModal();
        }}
      >
        <span className="leader-strip-label">Leaderboard</span>
        <Trophy className="leader-cup" aria-hidden="true" />
        {GAME_MODES.map(mode => {
          const best = scores.find(s => s.mode === mode);
          return (
            <span className="leader-best" key={mode}>
              {MODE_META[mode].label}
              <strong data-testid={`best-${mode}`}>{best ? points.format(best.score) : '—'}</strong>
            </span>
          );
        })}
        <ChevronRight size={18} strokeWidth={3} aria-hidden="true" />
      </button>

      <dialog
        className="leader-dialog"
        ref={dialog}
        id="leaderboard"
        aria-labelledby="leader-title"
        onClick={event => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="leader-panel">
          <header>
            <Trophy className="leader-cup" aria-hidden="true" />
            <div>
              <h2 id="leader-title">Leaderboard</h2>
              <p>Top {LEADERBOARD_LIMIT} rounds on this device</p>
            </div>
            <button type="button" className="home-close" aria-label="Close leaderboard"
              onClick={() => dialog.current?.close()}>
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          <div role="group" aria-label="Filter scores" className="leader-filters">
            {filters.map(mode => (
              <button key={mode} type="button" aria-pressed={mode === filter}
                onClick={() => setFilter(mode)}>
                {mode === 'all' ? 'All' : MODE_META[mode].label}
              </button>
            ))}
          </div>
          {rows.length ? (
            <ol className="leader-rows" key={filter} aria-label="Top scores" tabIndex={0}>
              {rows.map((entry, i) => (
                <li key={i}>
                  <span className="leader-rank">{i + 1}</span>
                  <div>
                    <strong>{MODE_META[entry.mode].label}</strong>
                    <p>{MATH_LEVELS.find(level => level.id === entry.mathLevel)?.label} · {date.format(entry.updatedAt)}</p>
                  </div>
                  <div className="leader-points">
                    <strong>{points.format(entry.score)}</strong>
                    <p>{entry.accuracy}% accuracy</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="leader-empty">
              <Trophy size={40} strokeWidth={1.6} aria-hidden="true" />
              <strong>Claim the first spot!</strong>
              <p>Finish a round {filter === 'all' ? '' : `of ${MODE_META[filter].label} `}with points to get on the board.</p>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
