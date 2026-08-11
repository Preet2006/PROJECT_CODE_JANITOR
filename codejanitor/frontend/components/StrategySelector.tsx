'use client';

import { motion } from 'framer-motion';
import { Cpu, MousePointer2, Sparkles, ChevronRight, ShieldCheck } from 'lucide-react';

interface StrategySelectorProps {
  onSelectAuto: () => void;
  onSelectManual: () => void;
  threatCount: number;
}

export default function StrategySelector({
  onSelectAuto,
  onSelectManual,
  threatCount,
}: StrategySelectorProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="absolute inset-0 bg-black/70 backdrop-blur-md"
      />

      {/* Card */}
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -16, scale: 0.96 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md"
      >
        {/* Card glow */}
        <div className="absolute -inset-px rounded-2xl bg-gradient-to-b from-white/[0.06] to-transparent pointer-events-none" />

        <div className="relative bg-zinc-950/95 border border-white/[0.07] rounded-2xl shadow-2xl overflow-hidden">
          {/* Top accent line */}
          <div className="h-px w-full bg-gradient-to-r from-transparent via-[#00FF41]/30 to-transparent" />

          <div className="p-7">
            {/* Header */}
            <div className="text-center mb-7">
              <div className="inline-flex items-center justify-center w-12 h-12 mb-4 rounded-2xl bg-[#00FF41]/[0.08] border border-[#00FF41]/15">
                <ShieldCheck className="w-5 h-5 text-[#00FF41]" />
              </div>
              <h2 className="text-xl font-semibold text-white mb-1.5 tracking-tight">
                Select Fix Strategy
              </h2>
              <p className="text-sm text-zinc-500">
                <span className="text-zinc-300 font-medium">{threatCount}</span>{' '}
                {threatCount === 1 ? 'vulnerability' : 'vulnerabilities'} detected
              </p>
            </div>

            {/* Options */}
            <div className="space-y-2.5">
              {/* Auto */}
              <motion.button
                id="auto-strategy-btn"
                onClick={onSelectAuto}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                className="
                  group w-full text-left p-4 rounded-xl
                  bg-zinc-900/60 border border-white/[0.05]
                  hover:bg-[#00FF41]/[0.04] hover:border-[#00FF41]/20
                  transition-all duration-200
                "
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex-shrink-0 flex items-center justify-center w-10 h-10 rounded-xl bg-[#00FF41]/[0.07] border border-[#00FF41]/10 group-hover:border-[#00FF41]/25 transition-colors">
                    <Cpu className="w-4.5 h-4.5 text-[#00FF41]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-sm font-semibold text-white">Auto Prioritization</span>
                      <span className="px-1.5 py-0.5 text-[9px] font-mono font-semibold tracking-wider text-[#00FF41] bg-[#00FF41]/[0.08] border border-[#00FF41]/20 rounded-md">
                        AI
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 leading-snug">
                      Fixes Critical issues first, fully automated
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-zinc-700 group-hover:text-[#00FF41] group-hover:translate-x-0.5 transition-all duration-200 flex-shrink-0" />
                </div>
              </motion.button>

              {/* Manual */}
              <motion.button
                id="manual-strategy-btn"
                onClick={onSelectManual}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                className="
                  group w-full text-left p-4 rounded-xl
                  bg-zinc-900/60 border border-white/[0.05]
                  hover:bg-blue-500/[0.04] hover:border-blue-500/20
                  transition-all duration-200
                "
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex-shrink-0 flex items-center justify-center w-10 h-10 rounded-xl bg-blue-500/[0.07] border border-blue-500/10 group-hover:border-blue-500/25 transition-colors">
                    <MousePointer2 className="w-4 h-4 text-blue-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-sm font-semibold text-white">Manual Selection</span>
                      <span className="px-1.5 py-0.5 text-[9px] font-mono font-semibold tracking-wider text-blue-400 bg-blue-500/[0.08] border border-blue-500/20 rounded-md">
                        OPERATOR
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 leading-snug">
                      Choose specific targets to remediate
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-zinc-700 group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all duration-200 flex-shrink-0" />
                </div>
              </motion.button>
            </div>

            {/* Footer note */}
            <p className="mt-5 text-center text-[11px] text-zinc-700 font-mono">
              Auto mode processes CRITICAL severity first
            </p>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
