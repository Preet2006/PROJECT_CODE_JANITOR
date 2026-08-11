'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Shield,
  Crosshair,
  CheckCircle2,
  ExternalLink,
  ArrowLeft,
  GitPullRequest,
  AlertCircle,
} from 'lucide-react';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

interface Vulnerability {
  id: string;
  title: string;
  file: string;
  line: number;
  riskScore: number;
  type?: string;
  description?: string;
}

interface RemediationConsoleProps {
  vulnerability: Vulnerability;
  repoUrl: string;
  prUrl?: string;
  onComplete: (prUrl?: string) => void;
  onReturn: () => void;
  useRealApi?: boolean;
  hideCompletionUI?: boolean;
}

interface LogEntry {
  id: number;
  text: string;
  type: 'recon' | 'plan' | 'exploit' | 'success' | 'defense' | 'patch' | 'verify' | 'info' | 'error' | 'warning';
}

function getLogColor(type: LogEntry['type']): string {
  switch (type) {
    case 'recon':   return 'text-yellow-400/90';
    case 'plan':    return 'text-orange-400/90';
    case 'exploit': return 'text-red-400/90';
    case 'success': return 'text-[#00FF41]';
    case 'defense': return 'text-blue-400/90';
    case 'patch':   return 'text-cyan-400/90';
    case 'verify':  return 'text-emerald-400/90';
    case 'error':   return 'text-red-500';
    case 'warning': return 'text-amber-500';
    default:        return 'text-zinc-500';
  }
}

function mapApiType(apiType: string): LogEntry['type'] {
  const m: Record<string, LogEntry['type']> = {
    recon: 'recon', plan: 'plan', exploit: 'exploit',
    success: 'success', defense: 'defense', patch: 'patch',
    verify: 'verify', info: 'info', error: 'error', warning: 'warning',
  };
  return m[apiType] || 'info';
}

export default function RemediationConsole({
  vulnerability,
  repoUrl,
  prUrl: externalPrUrl,
  onComplete,
  onReturn,
  useRealApi = true,
  hideCompletionUI = false,
}: RemediationConsoleProps) {
  const [consoleStage, setConsoleStage] = useState<'red-team' | 'blue-team' | 'completed'>('red-team');
  const [redTeamLogs, setRedTeamLogs] = useState<LogEntry[]>([
    { id: -1, text: '> Connecting to CodeJanitor API...', type: 'info' },
  ]);
  const [blueTeamLogs, setBlueTeamLogs] = useState<LogEntry[]>([]);
  const [generatedPrUrl, setGeneratedPrUrl] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const redTeamRef  = useRef<HTMLDivElement>(null);
  const blueTeamRef = useRef<HTMLDivElement>(null);
  const hasStarted  = useRef(false);

  const finalPrUrl = externalPrUrl || generatedPrUrl;

  // ─── Real API streaming ─────────────────────────────────────────────────────
  const runRealApiRemediation = useCallback(async () => {
    const controller = new AbortController();

    setRedTeamLogs([{ id: 0, text: '> Initiating connection...', type: 'info' }]);

    try {
      const repoMatch = repoUrl.match(/github\.com\/([^/]+\/[^/]+)/);
      const repo = repoMatch ? repoMatch[1] : repoUrl;

      setRedTeamLogs(prev => [
        ...prev,
        { id: 1, text: `> Repo: ${repo}`, type: 'info' },
        { id: 2, text: `> Target: ${vulnerability.title}`, type: 'recon' },
      ]);

      const requestBody = {
        repo_url: repo,
        vulnerability_id: parseInt(vulnerability.id) || 1,
        vulnerability: {
          id: vulnerability.id,
          title: vulnerability.title,
          file: vulnerability.file,
          line: vulnerability.line,
          riskScore: vulnerability.riskScore,
          type: vulnerability.type || vulnerability.title,
          description: vulnerability.description || '',
        },
      };

      const response = await fetch(`${API_BASE_URL}/api/fix`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`API ${response.status}: ${errText}`);
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No response body');

      const decoder = new TextDecoder();
      let buffer = '';
      let logId = 10;
      let replacedInitial = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const data = JSON.parse(line);

            // Final result
            if ('success' in data && 'pr_url' in data) {
              if (data.success && data.pr_url) setGeneratedPrUrl(data.pr_url);
              if (!data.success && data.error)  setApiError(data.error);
              setConsoleStage('completed');
              onComplete(data.pr_url || undefined);
              return;
            }

            // Log entry
            if (data.phase && data.message) {
              const entry: LogEntry = { id: logId++, text: data.message, type: mapApiType(data.type) };

              if (data.phase === 'red_team' || data.phase === 'init') {
                if (!replacedInitial) {
                  replacedInitial = true;
                  setRedTeamLogs([entry]);
                } else {
                  setRedTeamLogs(prev => [...prev, entry]);
                }
                setTimeout(() => {
                  if (redTeamRef.current) redTeamRef.current.scrollTop = redTeamRef.current.scrollHeight;
                }, 10);
              } else if (data.phase === 'blue_team' || data.phase === 'pr') {
                setConsoleStage('blue-team');
                setBlueTeamLogs(prev => [...prev, entry]);
                setTimeout(() => {
                  if (blueTeamRef.current) blueTeamRef.current.scrollTop = blueTeamRef.current.scrollHeight;
                }, 10);
              } else if (data.phase === 'error') {
                setApiError(data.message);
              }
            }
          } catch { /* ignore parse errors */ }
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const msg = (err as Error).message;
      setApiError(msg);
      setRedTeamLogs(prev => [...prev, { id: 999, text: `ERROR: ${msg}`, type: 'error' }]);
    }
  }, [repoUrl, vulnerability, onComplete]);

  // ─── Simulated fallback ─────────────────────────────────────────────────────
  const runSimulated = useCallback(async () => {
    const redSeq = [
      { text: '> PHASE 1: RECONNAISSANCE', type: 'recon' as const },
      { text: `  ├─ Target: ${vulnerability.file}:${vulnerability.line}`, type: 'recon' as const },
      { text: '  ├─ Scanning attack surface...', type: 'recon' as const },
      { text: '  └─ [OK] Recon complete', type: 'success' as const },
      { text: '> PHASE 2: EXPLOIT PLANNING', type: 'plan' as const },
      { text: '  ├─ Crafting exploit payload...', type: 'plan' as const },
      { text: '  └─ [OK] Exploit ready', type: 'success' as const },
      { text: '> PHASE 3: EXPLOITATION', type: 'exploit' as const },
      { text: '  ├─ Deploying payload...', type: 'exploit' as const },
      { text: '  ├─ Executing in sandbox...', type: 'exploit' as const },
      { text: '  └─ EXPLOIT CONFIRMED ✓', type: 'success' as const },
    ];
    const blueSeq = [
      { text: '> PHASE 1: THREAT ANALYSIS', type: 'defense' as const },
      { text: '  ├─ Reviewing exploit signature...', type: 'defense' as const },
      { text: '  └─ [OK] Analysis complete', type: 'verify' as const },
      { text: '> PHASE 2: PATCH GENERATION', type: 'patch' as const },
      { text: '  ├─ Generating secure code...', type: 'patch' as const },
      { text: '  └─ [OK] Patch generated', type: 'verify' as const },
      { text: '> PHASE 3: VERIFICATION', type: 'verify' as const },
      { text: '  ├─ Re-running exploit test...', type: 'verify' as const },
      { text: '  ├─ Exploit blocked ✓', type: 'verify' as const },
      { text: '  └─ PATCH VERIFIED // THREAT MITIGATED', type: 'success' as const },
    ];

    let i = 0;
    setRedTeamLogs([]);
    for (const log of redSeq) {
      await new Promise(r => setTimeout(r, 350));
      setRedTeamLogs(prev => [...prev, { id: i++, text: log.text, type: log.type }]);
      if (redTeamRef.current) redTeamRef.current.scrollTop = redTeamRef.current.scrollHeight;
    }

    await new Promise(r => setTimeout(r, 600));
    setConsoleStage('blue-team');

    for (const log of blueSeq) {
      await new Promise(r => setTimeout(r, 380));
      setBlueTeamLogs(prev => [...prev, { id: i++, text: log.text, type: log.type }]);
      if (blueTeamRef.current) blueTeamRef.current.scrollTop = blueTeamRef.current.scrollHeight;
    }

    await new Promise(r => setTimeout(r, 800));
    setConsoleStage('completed');
    onComplete();
  }, [vulnerability, onComplete]);

  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;
    if (useRealApi) runRealApiRemediation().catch(() => {});
    else runSimulated();
  }, []); // eslint-disable-line

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -16 }}
      transition={{ duration: 0.35 }}
      className="w-full space-y-4"
    >
      {/* ── Header bar ── */}
      <div className="flex items-center gap-3">
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={onReturn}
          className="flex items-center gap-1.5 px-3 py-2 text-xs text-zinc-400 hover:text-white bg-zinc-900/70 border border-white/[0.06] hover:border-white/[0.12] rounded-xl transition-all"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </motion.button>

        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-white truncate">Live Remediation</p>
          <p className="text-[11px] text-zinc-600 font-mono truncate">
            {vulnerability.title} · {vulnerability.file}:{vulnerability.line}
          </p>
        </div>

        {/* Stage pill */}
        <div className={`
          flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-medium font-mono border
          ${consoleStage === 'red-team'  ? 'text-red-400  bg-red-500/[0.06]  border-red-500/20'  : ''}
          ${consoleStage === 'blue-team' ? 'text-blue-400 bg-blue-500/[0.06] border-blue-500/20' : ''}
          ${consoleStage === 'completed' ? 'text-[#00FF41] bg-[#00FF41]/[0.06] border-[#00FF41]/20' : ''}
        `}>
          <span className={`
            w-1.5 h-1.5 rounded-full
            ${consoleStage === 'red-team'  ? 'bg-red-500  animate-pulse' : ''}
            ${consoleStage === 'blue-team' ? 'bg-blue-500 animate-pulse' : ''}
            ${consoleStage === 'completed' ? 'bg-[#00FF41]' : ''}
          `} />
          {consoleStage === 'red-team'  && 'RED TEAM'}
          {consoleStage === 'blue-team' && 'BLUE TEAM'}
          {consoleStage === 'completed' && 'COMPLETE'}
        </div>
      </div>

      {/* ── Error banner ── */}
      <AnimatePresence>
        {apiError && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="flex items-start gap-3 p-3.5 bg-red-950/30 border border-red-500/20 rounded-xl text-sm"
          >
            <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
            <span className="text-red-400 text-xs font-mono">{apiError}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Dual terminal panels ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Red Team */}
        <div className={`
          rounded-xl overflow-hidden border transition-all duration-400
          ${consoleStage === 'red-team'
            ? 'border-red-500/25 shadow-[0_0_24px_rgba(239,68,68,0.06)]'
            : 'border-white/[0.05]'
          }
        `}>
          {/* Panel header */}
          <div className="flex items-center gap-2.5 px-4 py-2.5 bg-zinc-950/80 border-b border-white/[0.04]">
            <Crosshair className={`w-3.5 h-3.5 ${consoleStage === 'red-team' ? 'text-red-400' : 'text-zinc-600'}`} />
            <span className="text-xs font-semibold text-zinc-400">Red Team</span>
            <div className="ml-auto flex items-center gap-1.5">
              {consoleStage === 'red-team' ? (
                <span className="flex items-center gap-1.5 text-[10px] font-mono text-red-400/70">
                  <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse" />
                  ATTACKING
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[10px] font-mono text-[#00FF41]/60">
                  <CheckCircle2 className="w-3 h-3" />
                  DONE
                </span>
              )}
            </div>
          </div>
          {/* Terminal */}
          <div
            ref={redTeamRef}
            className="h-72 overflow-y-auto p-3.5 bg-black/40 space-y-px"
          >
            {redTeamLogs.map(log => (
              <motion.div
                key={log.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className={`font-mono text-[11px] leading-6 ${getLogColor(log.type)}`}
              >
                {log.text || '\u00A0'}
              </motion.div>
            ))}
            {consoleStage === 'red-team' && (
              <motion.span
                animate={{ opacity: [1, 0, 1] }}
                transition={{ duration: 1, repeat: Infinity }}
                className="font-mono text-[11px] text-red-400"
              >▊</motion.span>
            )}
          </div>
        </div>

        {/* Blue Team */}
        <div className={`
          rounded-xl overflow-hidden border transition-all duration-400
          ${consoleStage === 'blue-team'
            ? 'border-blue-500/25 shadow-[0_0_24px_rgba(59,130,246,0.06)]'
            : consoleStage === 'completed'
            ? 'border-[#00FF41]/15'
            : 'border-white/[0.05]'
          }
        `}>
          {/* Panel header */}
          <div className="flex items-center gap-2.5 px-4 py-2.5 bg-zinc-950/80 border-b border-white/[0.04]">
            <Shield className={`w-3.5 h-3.5 ${consoleStage === 'blue-team' ? 'text-blue-400' : consoleStage === 'completed' ? 'text-[#00FF41]' : 'text-zinc-600'}`} />
            <span className="text-xs font-semibold text-zinc-400">Blue Team</span>
            <div className="ml-auto flex items-center gap-1.5">
              {consoleStage === 'red-team' && (
                <span className="text-[10px] font-mono text-zinc-700">STANDBY</span>
              )}
              {consoleStage === 'blue-team' && (
                <span className="flex items-center gap-1.5 text-[10px] font-mono text-blue-400/70">
                  <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse" />
                  DEFENDING
                </span>
              )}
              {consoleStage === 'completed' && (
                <span className="flex items-center gap-1 text-[10px] font-mono text-[#00FF41]/70">
                  <CheckCircle2 className="w-3 h-3" />
                  PATCHED
                </span>
              )}
            </div>
          </div>
          {/* Terminal */}
          <div
            ref={blueTeamRef}
            className="h-72 overflow-y-auto p-3.5 bg-black/40 space-y-px"
          >
            {blueTeamLogs.length === 0 && consoleStage === 'red-team' && (
              <div className="flex flex-col items-center justify-center h-full text-zinc-700">
                <Shield className="w-7 h-7 mb-2 opacity-20" />
                <p className="text-[11px] font-mono">Awaiting threat intelligence...</p>
              </div>
            )}
            {blueTeamLogs.map(log => (
              <motion.div
                key={log.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className={`font-mono text-[11px] leading-6 ${getLogColor(log.type)}`}
              >
                {log.text || '\u00A0'}
              </motion.div>
            ))}
            {consoleStage === 'blue-team' && (
              <motion.span
                animate={{ opacity: [1, 0, 1] }}
                transition={{ duration: 1, repeat: Infinity }}
                className="font-mono text-[11px] text-blue-400"
              >▊</motion.span>
            )}
          </div>
        </div>
      </div>

      {/* ── Completion card ── */}
      <AnimatePresence>
        {consoleStage === 'completed' && !hideCompletionUI && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="relative bg-zinc-900/70 border border-[#00FF41]/15 rounded-2xl overflow-hidden"
          >
            {/* Top accent line */}
            <div className="h-px w-full bg-gradient-to-r from-transparent via-[#00FF41]/30 to-transparent" />

            <div className="p-5 flex items-center gap-5 flex-wrap">
              {/* Success icon */}
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.15, type: 'spring', stiffness: 260 }}
                className="flex-shrink-0 flex items-center justify-center w-11 h-11 bg-[#00FF41]/[0.08] border border-[#00FF41]/20 rounded-xl"
              >
                <GitPullRequest className="w-5 h-5 text-[#00FF41]" />
              </motion.div>

              {/* Text */}
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-white mb-0.5">
                  {finalPrUrl ? 'Pull Request Created' : 'Remediation Complete'}
                </h3>
                <div className="flex items-center gap-3 text-[11px] text-zinc-600 font-mono">
                  <span className="flex items-center gap-1 text-[#00FF41]/60"><CheckCircle2 className="w-3 h-3" /> Exploit confirmed</span>
                  <span className="flex items-center gap-1 text-[#00FF41]/60"><CheckCircle2 className="w-3 h-3" /> Patch verified</span>
                  {finalPrUrl && <span className="flex items-center gap-1 text-[#00FF41]/60"><CheckCircle2 className="w-3 h-3" /> PR submitted</span>}
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 flex-shrink-0">
                {finalPrUrl && (
                  <motion.a
                    href={finalPrUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-black bg-[#00FF41] hover:bg-[#00FF41]/90 rounded-lg transition-all shadow-[0_0_16px_rgba(0,255,65,0.25)]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    View PR
                  </motion.a>
                )}
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={onReturn}
                  className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-zinc-400 hover:text-white bg-zinc-800/70 border border-white/[0.06] hover:border-white/[0.12] rounded-lg transition-all"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Dashboard
                </motion.button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
