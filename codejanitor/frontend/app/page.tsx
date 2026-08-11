'use client';

import { useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldAlert,
  CheckCircle2,
  Activity,
  Code2,
  FileWarning,
  Zap,
  Play,
  ExternalLink,
  GitPullRequest,
  Sparkles,
} from 'lucide-react';

import CommandBar from '@/components/CommandBar';
import { BentoGrid, BentoCard } from '@/components/BentoGrid';
import RemediationConsole from '@/components/RemediationConsole';
import StrategySelector from '@/components/StrategySelector';
import SelectableVulnerabilityList from '@/components/SelectableVulnerabilityList';
import ScanningOverlay from '@/components/ScanningOverlay';
import HelpWidget from '@/components/HelpWidget';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

interface Vulnerability {
  id: number;
  title: string;
  file: string;
  line: number;
  type: string;
  riskScore: number;
  description?: string;
  function?: string;
  severity?: string;
}

enum WorkflowStage {
  IDLE = 'IDLE',
  SCANNING = 'SCANNING',
  STRATEGY_SELECTION = 'STRATEGY_SELECTION',
  MANUAL_SELECTION = 'MANUAL_SELECTION',
  LIVE_OPS = 'LIVE_OPS',
  SUCCESS = 'SUCCESS',
}

async function scanRepository(repoUrl: string): Promise<{ vulnerabilities: Vulnerability[]; summary: any }> {
  const response = await fetch(`${API_BASE_URL}/api/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repo_url: repoUrl }),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Scan failed' }));
    throw new Error(error.detail || 'Scan failed');
  }

  const data = await response.json();
  return {
    vulnerabilities: data.vulnerabilities || [],
    summary: data.summary || {},
  };
}

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
};

const slideVariants = {
  enter: { opacity: 0, x: 20 },
  center: { opacity: 1, x: 0, transition: { duration: 0.35, ease: 'easeOut' } },
  exit: { opacity: 0, x: -20, transition: { duration: 0.25, ease: 'easeIn' } },
};

export default function Dashboard() {
  const [repoUrl, setRepoUrl] = useState('');
  const [scannedRepo, setScannedRepo] = useState('');
  const [stage, setStage] = useState<WorkflowStage>(WorkflowStage.IDLE);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [vulnerabilities, setVulnerabilities] = useState<Vulnerability[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [currentRemediationVuln, setCurrentRemediationVuln] = useState<Vulnerability | null>(null);
  const [remediatedIds, setRemediatedIds] = useState<Set<number>>(new Set());
  const [pendingQueue, setPendingQueue] = useState<Vulnerability[]>([]);
  const [prUrls, setPrUrls] = useState<Map<number, string>>(new Map());
  const [isAutoMode, setIsAutoMode] = useState(false);
  const [showContinuePrompt, setShowContinuePrompt] = useState(false);
  const [lastFixedVuln, setLastFixedVuln] = useState<Vulnerability | null>(null);

  const [metrics, setMetrics] = useState({ threats: 0, scanned: 0, fixed: 0, riskScore: 0 });
  const scanResultRef = useRef<{ vulnerabilities: Vulnerability[]; summary: any } | null>(null);

  const extractRepoInfo = (url: string) => {
    const cleanUrl = url.replace('https://', '').replace('http://', '').replace('github.com/', '');
    const match = cleanUrl.match(/^([^/]+)\/([^/]+)/);
    if (match) {
      return { owner: match[1], repo: match[2].replace('.git', '') };
    }
    return null;
  };

  const getGitHubUrl = () => {
    const repoInfo = extractRepoInfo(scannedRepo);
    return repoInfo ? `https://github.com/${repoInfo.owner}/${repoInfo.repo}` : 'https://github.com';
  };

  const sortedVulnerabilities = [...vulnerabilities].sort((a, b) => b.riskScore - a.riskScore);

  const animateMetricsAndTransition = (vulns: Vulnerability[], totalLines: number) => {
    const maxRisk = vulns.length > 0 ? Math.max(...vulns.map(v => v.riskScore)) : 8.0;
    let count = 0;
    const interval = setInterval(() => {
      count++;
      setMetrics({
        threats: Math.min(count, vulns.length),
        scanned: Math.min(Math.round(count * (totalLines / Math.max(vulns.length, 1))), totalLines),
        fixed: 0,
        riskScore: Math.min(Number(((count / Math.max(vulns.length, 1)) * maxRisk).toFixed(1)), maxRisk),
      });
      if (count >= vulns.length) {
        clearInterval(interval);
        setTimeout(() => setStage(WorkflowStage.STRATEGY_SELECTION), 400);
      }
    }, 120);
  };

  const handleScan = () => {
    if (!repoUrl || !repoUrl.trim()) {
      setError('Please enter a GitHub repository (owner/repo)');
      return;
    }

    setScannedRepo(repoUrl);
    setStage(WorkflowStage.SCANNING);
    setMetrics({ threats: 0, scanned: 0, fixed: 0, riskScore: 0 });
    setSelectedIds(new Set());
    setRemediatedIds(new Set());
    setPendingQueue([]);
    setError(null);

    setIsLoading(true);
    scanResultRef.current = null;
    scanRepository(repoUrl)
      .then(result => {
        scanResultRef.current = result;
        setVulnerabilities(result.vulnerabilities);
        const totalLines = result.summary?.scanned_files ? result.summary.scanned_files * 100 : 1000;
        animateMetricsAndTransition(result.vulnerabilities, totalLines);
      })
      .catch(err => {
        setError(err instanceof Error ? err.message : 'Scan failed');
        setVulnerabilities([]);
        setStage(WorkflowStage.IDLE);
      })
      .finally(() => setIsLoading(false));
  };

  const handleScanComplete = useCallback(async () => {
    if (scanResultRef.current) {
      const result = scanResultRef.current;
      const totalLines = result.summary?.scanned_files ? result.summary.scanned_files * 100 : 1000;
      animateMetricsAndTransition(result.vulnerabilities, totalLines);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const result = await scanRepository(scannedRepo);
      scanResultRef.current = result;
      setVulnerabilities(result.vulnerabilities);
      const totalLines = result.summary?.scanned_files ? result.summary.scanned_files * 100 : 1000;
      animateMetricsAndTransition(result.vulnerabilities, totalLines);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan failed');
      setVulnerabilities([]);
      setStage(WorkflowStage.STRATEGY_SELECTION);
    } finally {
      setIsLoading(false);
    }
  }, [scannedRepo]);

  const handleSelectAutoStrategy = () => {
    const sorted = [...vulnerabilities].sort((a, b) => b.riskScore - a.riskScore);
    setSelectedIds(new Set(sorted.map(v => v.id)));
    setIsAutoMode(true);
    setShowContinuePrompt(false);
    setPendingQueue(sorted.slice(1));
    setCurrentRemediationVuln(sorted[0]);
    setStage(WorkflowStage.LIVE_OPS);
  };

  const handleSelectManualStrategy = () => {
    setIsAutoMode(false);
    setStage(WorkflowStage.MANUAL_SELECTION);
  };

  const handleToggleSelection = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExecuteFix = async () => {
    if (selectedIds.size === 0) return;
    const selectedVulns = sortedVulnerabilities.filter(v => selectedIds.has(v.id));
    setIsAutoMode(false);
    setShowContinuePrompt(false);
    setPendingQueue(selectedVulns.slice(1));
    setCurrentRemediationVuln(selectedVulns[0]);
    setStage(WorkflowStage.LIVE_OPS);
  };

  const handleRemediationComplete = (prUrl?: string) => {
    if (currentRemediationVuln) {
      const nextRemediated = new Set(remediatedIds);
      nextRemediated.add(currentRemediationVuln.id);
      setRemediatedIds(nextRemediated);
      setMetrics(prev => ({ ...prev, fixed: prev.fixed + 1 }));

      if (prUrl) {
        setPrUrls(prev => new Map(prev).set(currentRemediationVuln.id, prUrl));
      }

      if (pendingQueue.length > 0) {
        if (isAutoMode) {
          setLastFixedVuln(currentRemediationVuln);
          setShowContinuePrompt(true);
        } else {
          const next = pendingQueue[0];
          setPendingQueue(pendingQueue.slice(1));
          setCurrentRemediationVuln(next);
        }
      } else {
        setStage(WorkflowStage.SUCCESS);
      }
    }
  };

  const handleContinueToNext = () => {
    const next = pendingQueue[0];
    setPendingQueue(pendingQueue.slice(1));
    setCurrentRemediationVuln(next);
    setShowContinuePrompt(false);
    setLastFixedVuln(null);
  };

  const handleReturnToDashboard = () => {
    const remaining = vulnerabilities.filter(v => !remediatedIds.has(v.id));
    if (remaining.length > 0) {
      setSelectedIds(new Set());
      setCurrentRemediationVuln(null);
      setPendingQueue([]);
      setShowContinuePrompt(false);
      setLastFixedVuln(null);
      setIsAutoMode(false);
      setStage(WorkflowStage.MANUAL_SELECTION);
    } else {
      handleScanNewRepo();
    }
  };

  const handleScanNewRepo = () => {
    setStage(WorkflowStage.IDLE);
    setRepoUrl('');
    setScannedRepo('');
    setVulnerabilities([]);
    setRemediatedIds(new Set());
    setPrUrls(new Map());
    setSelectedIds(new Set());
    setCurrentRemediationVuln(null);
    setPendingQueue([]);
    setShowContinuePrompt(false);
    setLastFixedVuln(null);
    setIsAutoMode(false);
    setMetrics({ threats: 0, scanned: 0, fixed: 0, riskScore: 0 });
  };

  const handleFixMoreIssues = () => {
    setSelectedIds(new Set());
    setCurrentRemediationVuln(null);
    setPendingQueue([]);
    setShowContinuePrompt(false);
    setLastFixedVuln(null);
    setIsAutoMode(false);
    setStage(WorkflowStage.MANUAL_SELECTION);
  };

  // ─── Render components ──────────────────────────────────────────────────────
  const renderHeader = () => (
    <motion.header variants={fadeUp} className="text-center space-y-6 pt-4">
      {/* Brand logo badge */}
      <div className="flex justify-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 bg-zinc-900/60 border border-white/[0.06] rounded-full">
          <span className="w-1.5 h-1.5 bg-[#00FF41] rounded-full animate-pulse" />
          <span className="text-[10px] text-zinc-400 font-mono uppercase tracking-widest pt-0.5">
            Autonomous Security Remediation
          </span>
        </div>
      </div>

      <div className="space-y-3">
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-white leading-tight">
          CodeJanitor
        </h1>
        <p className="text-zinc-500 text-sm max-w-md mx-auto leading-relaxed">
          AI-powered vulnerability detection with automated offensive verification and secure patch creation.
        </p>
      </div>
    </motion.header>
  );

  return (
    <main className="min-h-screen bg-[#0a0a0b] relative overflow-hidden flex flex-col items-center">
      {/* Matrix grid backdrop */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.007)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.007)_1px,transparent_1px)] bg-[size:50px_50px] pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(0,255,65,0.015),transparent_45%)] pointer-events-none" />

      <div className="relative z-10 w-full max-w-4xl px-4 py-12 md:py-16 space-y-12">
        {/* Core Header */}
        <AnimatePresence mode="wait">
          {stage !== WorkflowStage.LIVE_OPS && stage !== WorkflowStage.SUCCESS && (
            <motion.div
              key="header-anim"
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
            >
              {renderHeader()}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="space-y-8">
          {/* IDLE state */}
          <AnimatePresence mode="wait">
            {stage === WorkflowStage.IDLE && (
              <motion.div
                key="idle-view"
                variants={fadeUp}
                initial="hidden"
                animate="visible"
                exit={{ opacity: 0, y: -12 }}
                className="space-y-4"
              >
                <CommandBar
                  value={repoUrl}
                  onChange={setRepoUrl}
                  onSubmit={handleScan}
                  isLoading={false}
                  placeholder="github.com/username/repository"
                />

                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="p-3.5 bg-red-950/30 border border-red-500/20 rounded-xl text-red-400 text-xs font-mono text-center max-w-xl mx-auto"
                  >
                    {error}
                  </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* SCANNING stage */}
          <AnimatePresence mode="wait">
            {stage === WorkflowStage.SCANNING && (
              <motion.div
                key="scanning-view"
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
              >
                <ScanningOverlay repoName={scannedRepo} onComplete={handleScanComplete} />
              </motion.div>
            )}
          </AnimatePresence>

          {/* STRATEGY & MANUAL SELECTION stage */}
          <AnimatePresence mode="wait">
            {(stage === WorkflowStage.STRATEGY_SELECTION || stage === WorkflowStage.MANUAL_SELECTION) && (
              <motion.section
                key="vulns-list-view"
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className={`space-y-6 transition-all duration-300 ${
                  stage === WorkflowStage.STRATEGY_SELECTION ? 'blur-[3px] opacity-40 select-none pointer-events-none' : ''
                }`}
              >
                {/* Bento metrics grid */}
                <BentoGrid>
                  <BentoCard
                    title="Threats Found"
                    value={vulnerabilities.length - remediatedIds.size}
                    subtitle="Critical"
                    icon={ShieldAlert}
                    accent="red"
                    delay={0.05}
                  />
                  <BentoCard
                    title="Lines Checked"
                    value={metrics.scanned.toLocaleString()}
                    subtitle="Analysis"
                    icon={Code2}
                    accent="blue"
                    delay={0.1}
                  />
                  <BentoCard
                    title="Risk Level"
                    value={`${metrics.riskScore.toFixed(1)}/10`}
                    subtitle="Severity"
                    icon={Activity}
                    accent="yellow"
                    delay={0.15}
                  />
                </BentoGrid>

                {/* List header */}
                <div className="flex items-center justify-between border-b border-white/[0.04] pb-3 pt-4">
                  <div className="flex items-center gap-2">
                    <FileWarning className="w-4 h-4 text-red-400" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 font-mono">
                      Detected Vulnerabilities
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-600">
                    {sortedVulnerabilities.length - remediatedIds.size} remaining
                  </span>
                </div>

                {/* List */}
                <SelectableVulnerabilityList
                  vulnerabilities={sortedVulnerabilities.filter(v => !remediatedIds.has(v.id))}
                  selectedIds={selectedIds}
                  onToggleSelection={handleToggleSelection}
                  isSelectable={stage === WorkflowStage.MANUAL_SELECTION}
                />

                {stage === WorkflowStage.MANUAL_SELECTION && (
                  <p className="text-center text-[11px] text-zinc-600 font-mono pt-2">
                    Click issues to select them for remediation
                  </p>
                )}
              </motion.section>
            )}
          </AnimatePresence>

          {/* Strategy selector overlay modal */}
          <AnimatePresence>
            {stage === WorkflowStage.STRATEGY_SELECTION && (
              <StrategySelector
                onSelectAuto={handleSelectAutoStrategy}
                onSelectManual={handleSelectManualStrategy}
                threatCount={vulnerabilities.length}
              />
            )}
          </AnimatePresence>

          {/* Floating Action Button for Manual execution */}
          <AnimatePresence>
            {stage === WorkflowStage.MANUAL_SELECTION && selectedIds.size > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 16 }}
                className="fixed bottom-8 left-1/2 -translate-x-1/2 z-40"
              >
                <motion.button
                  id="execute-fix-button"
                  onClick={handleExecuteFix}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="
                    flex items-center gap-2.5 px-6 py-3.5
                    text-xs font-semibold text-black bg-[#00FF41]
                    rounded-xl shadow-2xl transition-all duration-300
                    shadow-[0_0_30px_rgba(0,255,65,0.3)]
                  "
                >
                  <Play className="w-4 h-4 fill-black" />
                  <span>EXECUTE REMEDIATION</span>
                  <span className="px-1.5 py-0.5 text-[10px] bg-black/10 rounded-md font-mono font-bold">
                    {selectedIds.size}
                  </span>
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* LIVE_OPS - Remediation execution console */}
          <AnimatePresence mode="wait">
            {stage === WorkflowStage.LIVE_OPS && currentRemediationVuln && !showContinuePrompt && (
              <motion.div
                key={`console-${currentRemediationVuln.id}`}
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
              >
                <RemediationConsole
                  vulnerability={{
                    id: String(currentRemediationVuln.id),
                    title: currentRemediationVuln.title,
                    file: currentRemediationVuln.file,
                    line: currentRemediationVuln.line,
                    riskScore: currentRemediationVuln.riskScore,
                    type: currentRemediationVuln.type,
                    description: currentRemediationVuln.description,
                  }}
                  repoUrl={getGitHubUrl()}
                  onComplete={handleRemediationComplete}
                  onReturn={handleReturnToDashboard}
                  useRealApi={true}
                  hideCompletionUI={isAutoMode}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Auto Mode - Continue Prompt */}
          <AnimatePresence mode="wait">
            {stage === WorkflowStage.LIVE_OPS && showContinuePrompt && lastFixedVuln && (
              <motion.div
                key="auto-prompt"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                className="max-w-md mx-auto"
              >
                <div className="bg-zinc-950 border border-white/[0.06] rounded-2xl p-6 text-center space-y-5">
                  <div className="inline-flex items-center justify-center w-11 h-11 bg-emerald-500/[0.08] border border-emerald-500/20 rounded-full">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  </div>

                  <div className="space-y-1">
                    <h2 className="text-base font-semibold text-white">Vulnerability Patched</h2>
                    <p className="text-xs text-zinc-500 font-mono leading-relaxed">
                      {lastFixedVuln.title}
                    </p>
                  </div>

                  <p className="text-[11px] text-zinc-600 font-mono">
                    {pendingQueue.length} {pendingQueue.length === 1 ? 'task' : 'tasks'} remaining in queue
                  </p>

                  <div className="flex gap-2">
                    <motion.button
                      onClick={handleContinueToNext}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className="flex-1 py-2.5 text-xs font-semibold text-black bg-[#00FF41] rounded-lg transition-all shadow-[0_0_16px_rgba(0,255,65,0.25)]"
                    >
                      Continue
                    </motion.button>
                    <motion.button
                      onClick={() => {
                        setShowContinuePrompt(false);
                        setStage(WorkflowStage.SUCCESS);
                      }}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className="px-4 py-2.5 text-xs font-semibold text-zinc-400 hover:text-white bg-zinc-900 border border-white/[0.06] rounded-lg transition-all"
                    >
                      Finish
                    </motion.button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* SUCCESS state */}
          <AnimatePresence mode="wait">
            {stage === WorkflowStage.SUCCESS && (
              <motion.div
                key="success-view"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                className="max-w-xl mx-auto space-y-6"
              >
                {/* Header */}
                <div className="text-center space-y-4">
                  <div className="inline-flex items-center justify-center w-12 h-12 bg-emerald-500/[0.08] border border-emerald-500/20 rounded-2xl">
                    <Sparkles className="w-5 h-5 text-emerald-400" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-xl font-semibold text-white">Remediation Success</h2>
                    <p className="text-xs text-zinc-500">
                      Security patches have been successfully committed and verified
                    </p>
                  </div>
                </div>

                {/* Pull requests list */}
                {prUrls.size > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 px-1 pb-1">
                      <GitPullRequest className="w-3.5 h-3.5 text-zinc-500" />
                      <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider font-mono">
                        Submitted Pull Requests
                      </span>
                    </div>

                    <div className="space-y-2">
                      {Array.from(remediatedIds).map((vulnId) => {
                        const vuln = vulnerabilities.find(v => v.id === vulnId);
                        const prUrl = prUrls.get(vulnId);
                        if (!vuln) return null;

                        return (
                          <div
                            key={vulnId}
                            className="flex items-center justify-between p-4 bg-zinc-900/40 border border-white/[0.05] rounded-xl hover:border-white/[0.09] transition-all"
                          >
                            <div className="min-w-0 pr-4">
                              <h4 className="text-xs font-semibold text-white truncate mb-0.5">{vuln.title}</h4>
                              <p className="text-[10px] text-zinc-600 font-mono truncate">
                                {vuln.file}:{vuln.line}
                              </p>
                            </div>
                            {prUrl && (
                              <a
                                href={prUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-semibold text-[#00FF41] bg-[#00FF41]/[0.08] border border-[#00FF41]/20 rounded-lg hover:bg-[#00FF41]/[0.15] transition-all flex-shrink-0"
                              >
                                <ExternalLink className="w-3 h-3" />
                                View PR
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Primary actions */}
                <div className="flex flex-col items-center gap-3.5 pt-4">
                  <a
                    href={getGitHubUrl() + '/pulls'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-6 py-3 text-xs font-semibold text-black bg-[#00FF41] rounded-xl shadow-2xl transition-all shadow-[0_0_16px_rgba(0,255,65,0.25)]"
                  >
                    <GitPullRequest className="w-3.5 h-3.5" />
                    Open Pull Requests page
                  </a>

                  <div className="flex gap-2">
                    {vulnerabilities.filter(v => !remediatedIds.has(v.id)).length > 0 && (
                      <button
                        onClick={handleFixMoreIssues}
                        className="px-4 py-2.5 text-xs font-semibold text-zinc-300 hover:text-white bg-zinc-900 border border-white/[0.06] hover:border-white/[0.12] rounded-lg transition-all"
                      >
                        Fix Remaining Issues
                      </button>
                    )}

                    <button
                      onClick={handleScanNewRepo}
                      className="px-4 py-2.5 text-xs font-semibold text-zinc-400 hover:text-white bg-zinc-950 border border-white/[0.04] hover:border-white/[0.08] rounded-lg transition-all"
                    >
                      New Repository
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <HelpWidget />
    </main>
  );
}
