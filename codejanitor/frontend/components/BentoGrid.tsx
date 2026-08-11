'use client';

import { motion } from 'framer-motion';
import { LucideIcon } from 'lucide-react';
import React from 'react';

interface BentoCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  accent?: 'green' | 'red' | 'blue' | 'yellow' | 'neutral';
  delay?: number;
  className?: string;
}

const accentMap = {
  green:   { icon: 'text-[#00FF41]', bg: 'bg-[#00FF41]/[0.08]', border: 'border-[#00FF41]/10', hover: 'group-hover:border-[#00FF41]/20', val: 'text-[#00FF41]' },
  red:     { icon: 'text-red-400',   bg: 'bg-red-500/[0.08]',   border: 'border-red-500/10',   hover: 'group-hover:border-red-500/25',   val: 'text-red-400'   },
  blue:    { icon: 'text-blue-400',  bg: 'bg-blue-500/[0.08]',  border: 'border-blue-500/10',  hover: 'group-hover:border-blue-400/25',  val: 'text-blue-400'  },
  yellow:  { icon: 'text-amber-400', bg: 'bg-amber-500/[0.08]', border: 'border-amber-500/10', hover: 'group-hover:border-amber-400/25', val: 'text-amber-400' },
  neutral: { icon: 'text-zinc-400',  bg: 'bg-zinc-700/40',      border: 'border-white/[0.05]', hover: 'group-hover:border-white/10',    val: 'text-white'     },
};

export function BentoCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = 'neutral',
  delay = 0,
  className = '',
}: BentoCardProps) {
  const c = accentMap[accent];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: 'easeOut' }}
      className={`
        group relative overflow-hidden
        bg-zinc-900/60 backdrop-blur-md
        border ${c.border} ${c.hover}
        rounded-2xl p-5
        transition-all duration-300
        ${className}
      `}
    >
      {/* Subtle inner glow on top */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/[0.08] to-transparent" />

      <div className="flex items-start justify-between mb-4">
        <div className={`inline-flex items-center justify-center w-9 h-9 rounded-xl ${c.bg} border ${c.border}`}>
          <Icon className={`w-4 h-4 ${c.icon}`} />
        </div>
        {subtitle && (
          <span className="text-[10px] font-mono text-zinc-600 uppercase tracking-widest pt-0.5">
            {subtitle}
          </span>
        )}
      </div>

      <div>
        <p className={`text-3xl font-semibold tracking-tight mb-0.5 ${c.val}`}>
          {value}
        </p>
        <p className="text-xs text-zinc-500 font-medium">{title}</p>
      </div>
    </motion.div>
  );
}

interface BentoGridProps {
  children: React.ReactNode;
  className?: string;
}

export function BentoGrid({ children, className = '' }: BentoGridProps) {
  return (
    <div className={`grid grid-cols-1 sm:grid-cols-3 gap-3 ${className}`}>
      {children}
    </div>
  );
}
