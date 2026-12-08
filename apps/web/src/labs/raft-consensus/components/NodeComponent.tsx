import { motion } from 'framer-motion';
import type { NodeState } from '../simulation/types';

interface NodeProps {
  id: string;
  state: NodeState;
  term: number;
  timer?: { duration: number; key: number };
  x: number;
  y: number;
  onKill: (id: string) => void;
  onRevive: (id: string) => void;
}

export function NodeComponent({ id, state, term, timer, x, y, onKill, onRevive }: NodeProps) {
  const themeColors: Record<NodeState, { bg: string, border: string, text: string, svg: string }> = {
    FOLLOWER: { bg: 'bg-[var(--bg-surface)]', border: 'border-[var(--border-color)]', text: 'text-[var(--ink-primary)]', svg: 'stroke-stone-400 dark:stroke-stone-500' },
    CANDIDATE: { bg: 'bg-orange-500', border: 'border-stone-900', text: 'text-stone-900', svg: 'stroke-stone-900' },
    LEADER: { bg: 'bg-emerald-400', border: 'border-stone-900', text: 'text-stone-900', svg: 'stroke-stone-900' },
    DEAD: { bg: 'bg-stone-800', border: 'border-[var(--border-color)]', text: 'text-white', svg: 'stroke-stone-600' },
  };

  const theme = themeColors[state];

  return (
    <motion.div
      className={`absolute w-28 h-28 sm:w-32 sm:h-32 rounded-none flex flex-col items-center justify-center font-medium border-4 shadow-[var(--shadow-default)] cursor-pointer transition-colors duration-500 ${theme.bg} ${theme.border} ${theme.text}`}
      style={{ left: x, top: y, x: "-50%", y: "-50%" }}
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.98 }}
      onClick={() => state === 'DEAD' ? onRevive(id) : onKill(id)}
      layout
    >
      <span className="text-lg sm:text-xl font-bold tracking-tight">{id}</span>
      <span className="text-[10px] font-bold opacity-80 uppercase tracking-[0.2em] mt-1">{state}</span>
      <span className="text-xs font-mono mt-1.5 text-[var(--ink-primary)] bg-[var(--bg-surface)] px-2 py-0.5 rounded-none border-2 border-[var(--border-color)] shadow-[var(--shadow-sm)]">Term {term}</span>
      
      {/* Pulse effect for Leader */}
      {state === 'LEADER' && (
        <motion.div
          className="absolute inset-0 rounded-none border-4 border-emerald-400"
          animate={{ scale: [1, 1.15, 1], opacity: [1, 0, 1] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
        />
      )}

      {/* Progress Bar for Election Timeout */}
      {state !== 'LEADER' && state !== 'DEAD' && timer && (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100">
          <motion.rect
            key={timer.key}
            x="0"
            y="0"
            width="100"
            height="100"
            fill="transparent"
            className={theme.svg}
            strokeWidth="4"
            initial={{ pathLength: 1 }}
            animate={{ pathLength: 0 }}
            transition={{ duration: timer.duration / 1000, ease: 'linear' }}
          />
        </svg>
      )}
    </motion.div>
  );
}
