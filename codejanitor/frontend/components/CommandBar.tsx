'use client';

import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Zap, ArrowRight, Loader2 } from 'lucide-react';

interface CommandBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isLoading?: boolean;
  placeholder?: string;
}

export default function CommandBar({
  value,
  onChange,
  onSubmit,
  isLoading = false,
  placeholder = 'Enter repository URL...',
}: CommandBarProps) {
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
      className="w-full max-w-2xl mx-auto"
    >
      {/* Input wrapper */}
      <div className="relative">
        {/* Green glow behind input when focused */}
        <AnimatePresence>
          {isFocused && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute -inset-px rounded-2xl"
              style={{
                background: 'linear-gradient(135deg, rgba(0,255,65,0.18) 0%, rgba(0,255,65,0.05) 100%)',
                filter: 'blur(8px)',
              }}
            />
          )}
        </AnimatePresence>

        <div
          className={`
            relative flex items-center gap-3 px-5 py-3.5
            rounded-2xl transition-all duration-300
            bg-zinc-900/90 backdrop-blur-xl
            border
            ${isFocused
              ? 'border-[#00FF41]/30 shadow-[0_0_0_1px_rgba(0,255,65,0.08)]'
              : 'border-white/[0.07] hover:border-white/[0.12]'
            }
          `}
        >
          {/* Icon */}
          <Search
            className={`w-4 h-4 flex-shrink-0 transition-colors duration-300 ${
              isFocused ? 'text-[#00FF41]' : 'text-zinc-500'
            }`}
          />

          {/* Input */}
          <input
            ref={inputRef}
            id="repo-url-input"
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            onKeyDown={(e) => e.key === 'Enter' && !isLoading && onSubmit()}
            placeholder={placeholder}
            autoComplete="off"
            spellCheck={false}
            className="
              flex-1 min-w-0 bg-transparent outline-none
              text-zinc-100 placeholder-zinc-600
              font-mono text-sm tracking-wide
            "
          />

          {/* Keyboard hint */}
          <div className="hidden sm:flex items-center gap-1 flex-shrink-0">
            <kbd className="px-1.5 py-0.5 text-[10px] text-zinc-600 bg-zinc-800/80 border border-white/[0.06] rounded font-mono">
              ⌘K
            </kbd>
          </div>

          {/* Divider */}
          <div className="w-px h-5 bg-white/[0.06] flex-shrink-0" />

          {/* Scan button */}
          <motion.button
            id="scan-button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            onClick={onSubmit}
            disabled={isLoading || !value.trim()}
            className={`
              relative flex items-center gap-2 px-4 py-2
              rounded-xl text-sm font-medium flex-shrink-0
              transition-all duration-200
              ${isLoading || !value.trim()
                ? 'text-zinc-600 bg-zinc-800/60 cursor-not-allowed'
                : 'text-[#00FF41] bg-[#00FF41]/[0.08] hover:bg-[#00FF41]/[0.15] border border-[#00FF41]/20 hover:border-[#00FF41]/35'
              }
            `}
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Scanning</span>
              </>
            ) : (
              <>
                <Zap className="w-3.5 h-3.5" />
                <span>Scan</span>
                <ArrowRight className="w-3 h-3 opacity-40" />
              </>
            )}
          </motion.button>
        </div>
      </div>

      {/* Helper text */}
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.35 }}
        className="text-center mt-3 text-zinc-600 text-xs font-mono tracking-wide"
      >
        Try:{' '}
        <button
          onClick={() => onChange('Preet2006/test')}
          className="text-zinc-500 hover:text-zinc-300 transition-colors underline underline-offset-2 decoration-zinc-700"
        >
          Preet2006/test
        </button>{' '}
        for a live demo
      </motion.p>
    </motion.div>
  );
}
