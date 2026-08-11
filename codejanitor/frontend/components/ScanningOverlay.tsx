'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ShieldAlert, Search, FileCode, Loader2 } from 'lucide-react';

interface ScanningOverlayProps {
  repoName: string;
  onComplete: () => void;
}

const stages = [
  { text: 'Cloning repository...', icon: FileCode },
  { text: 'Parsing source files...', icon: Search },
  { text: 'Running vulnerability analysis...', icon: ShieldAlert },
  { text: 'Scoring risk levels...', icon: ShieldAlert },
  { text: 'Building threat report...', icon: FileCode },
];

const logMessages = (repo: string) => [
  `$ git clone https://github.com/${repo}`,
  'Receiving objects: 100%...',
  '$ codejanitor scan --deep .',
  '[INIT] Loading vulnerability patterns...',
  '[PARSE] Analyzing Python files...',
  '[DETECT] Checking SQL injection vectors...',
  '[DETECT] Checking command injection...',
  '[DETECT] Checking path traversal...',
  '[SCORE] Calculating CVSS risk scores...',
  '[DONE] Generating security report...',
];

export default function ScanningOverlay({ repoName, onComplete }: ScanningOverlayProps) {
  const [progress, setProgress] = useState(0);
  const [stageIndex, setStageIndex] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);
  const messages = logMessages(repoName);

  useEffect(() => {
    // Progress bar
    const progressTimer = setInterval(() => {
      setProgress(prev => {
        if (prev >= 100) { clearInterval(progressTimer); return 100; }
        return prev + 1.6;
      });
    }, 50);

    // Stage advancement
    const stageTimer = setInterval(() => {
      setStageIndex(prev => {
        if (prev >= stages.length - 1) {
          clearInterval(stageTimer);
          setTimeout(onComplete, 600);
          return prev;
        }
        return prev + 1;
      });
    }, 600);

    // Log lines
    let logIdx = 0;
    const logTimer = setInterval(() => {
      if (logIdx < messages.length) {
        setLogs(prev => [...prev, messages[logIdx]]);
        logIdx++;
      } else {
        clearInterval(logTimer);
      }
    }, 280);

    return () => {
      clearInterval(progressTimer);
      clearInterval(stageTimer);
      clearInterval(logTimer);
    };
  }, [repoName, onComplete]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.35 }}
      className="w-full"
    >
      <div className="relative bg-zinc-900/70 backdrop-blur-xl border border-white/[0.06] rounded-2xl overflow-hidden">
        {/* Top accent */}
        <div className="h-px w-full bg-gradient-to-r from-transparent via-[#00FF41]/25 to-transparent" />

        {/* Scan sweep animation */}
        <motion.div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'linear-gradient(180deg, rgba(0,255,65,0.02) 0%, transparent 100%)',
          }}
          animate={{ opacity: [0.3, 0.7, 0.3] }}
          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
        />

        <div className="relative p-6 space-y-5">
          {/* Header */}
          <div className="flex items-center gap-3">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
              className="flex-shrink-0 flex items-center justify-center w-9 h-9 rounded-xl bg-[#00FF41]/[0.08] border border-[#00FF41]/15"
            >
              <Loader2 className="w-4 h-4 text-[#00FF41]" />
            </motion.div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">Security Scan Running</p>
              <p className="text-xs text-zinc-500 font-mono truncate">{repoName}</p>
            </div>
            <div className="ml-auto flex-shrink-0">
              <span className="text-sm font-mono font-semibold text-[#00FF41]">
                {Math.min(100, Math.round(progress))}%
              </span>
            </div>
          </div>

          {/* Progress bar */}
          <div className="space-y-1.5">
            <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
              <motion.div
                className="h-full bg-gradient-to-r from-[#00FF41]/70 to-[#00FF41] rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(100, progress)}%` }}
                transition={{ duration: 0.15, ease: 'linear' }}
              />
            </div>
            <p className="text-[11px] text-zinc-600 font-mono">{stages[stageIndex]?.text}</p>
          </div>

          {/* Stage dots */}
          <div className="flex items-center gap-1.5">
            {stages.map((_, i) => (
              <motion.div
                key={i}
                className={`h-1 rounded-full transition-all duration-400 ${
                  i <= stageIndex ? 'bg-[#00FF41]' : 'bg-zinc-800'
                }`}
                animate={{ width: i <= stageIndex ? 24 : 8 }}
                transition={{ duration: 0.3 }}
              />
            ))}
          </div>

          {/* Terminal output */}
          <div className="bg-black/60 border border-white/[0.04] rounded-xl p-4 h-36 overflow-y-auto scrollbar-thin">
            {logs.filter(Boolean).map((log, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
                className={`font-mono text-[11px] leading-6 ${
                  log.startsWith('$')
                    ? 'text-[#00FF41]'
                    : log.startsWith('[DONE]')
                    ? 'text-emerald-400'
                    : log.startsWith('[DETECT]') || log.startsWith('[SCORE]')
                    ? 'text-amber-400/80'
                    : 'text-zinc-500'
                }`}
              >
                {log}
              </motion.div>
            ))}
            <motion.span
              animate={{ opacity: [1, 0, 1] }}
              transition={{ duration: 1, repeat: Infinity }}
              className="font-mono text-[11px] text-[#00FF41]"
            >
              ▊
            </motion.span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
