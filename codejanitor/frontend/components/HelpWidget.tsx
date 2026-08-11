'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronDown, HelpCircle, ShieldAlert } from 'lucide-react';

interface Question {
  id: string;
  question: string;
  answer: string;
}

const HELP_QUESTIONS: Question[] = [
  {
    id: 'start-scan',
    question: 'How do I start a scan?',
    answer: 'Paste your GitHub repository URL (e.g. "Preet2006/test") into the search input and click "Scan". Scanning completes in 10-30 seconds depending on size.',
  },
  {
    id: 'red-blue-team',
    question: 'What does the Red/Blue Team do?',
    answer: 'The Red Team attempts offensive exploit execution inside a secure docker container to confirm vulnerabilities. The Blue Team then generates secure patched code and commits it as a Pull Request.',
  },
  {
    id: 'code-safety',
    question: 'Is my repository safe?',
    answer: 'Yes. All offensive verification tests run inside isolated, ephemeral docker sandboxes. The code is only cloned temporary and deleted immediately.',
  },
  {
    id: 'scan-duration',
    question: 'What vulnerabilities are supported?',
    answer: 'Common injection vectors (SQL, command injection, path traversal) and credentials/secrets leak detection.',
  },
];

export default function HelpWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const togglePanel = () => {
    setIsOpen(!isOpen);
    if (!isOpen) setExpandedId(null);
  };

  return (
    <>
      {/* Floating Action Button */}
      <motion.button
        onClick={togglePanel}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        className="
          fixed bottom-5 right-5 z-50
          w-11 h-11
          bg-[#00FF41]/[0.08] hover:bg-[#00FF41]/[0.15]
          text-[#00FF41]
          rounded-full border border-[#00FF41]/25
          flex items-center justify-center
          transition-all shadow-xl shadow-black/50
        "
        aria-label="Help Guide"
      >
        <AnimatePresence mode="wait">
          {isOpen ? (
            <motion.div
              key="close"
              initial={{ rotate: -45, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: 45, opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <X className="w-4.5 h-4.5" />
            </motion.div>
          ) : (
            <motion.div
              key="help"
              initial={{ rotate: -45, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: 45, opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <HelpCircle className="w-4.5 h-4.5" />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.button>

      {/* Help Panel */}
      <AnimatePresence>
        {isOpen && (
          <>
            {/* Backdrop for close */}
            <div onClick={togglePanel} className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs" />

            {/* Panel */}
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="
                fixed bottom-18 right-5 z-45
                w-[calc(100vw-2.5rem)] sm:w-80
                bg-zinc-950/95 border border-white/[0.06]
                rounded-2xl shadow-2xl overflow-hidden
                flex flex-col
              "
            >
              {/* Header */}
              <div className="p-4 border-b border-white/[0.04]">
                <div className="flex items-center gap-2.5">
                  <div className="flex-shrink-0 flex items-center justify-center w-8 h-8 rounded-lg bg-[#00FF41]/[0.08] border border-[#00FF41]/10">
                    <ShieldAlert className="w-4 h-4 text-[#00FF41]" />
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-white">System Guide</h3>
                    <p className="text-[10px] text-zinc-500 font-mono">CodeJanitor v1.0</p>
                  </div>
                </div>
              </div>

              {/* Questions */}
              <div className="p-3 space-y-1.5 max-h-72 overflow-y-auto scrollbar-thin">
                {HELP_QUESTIONS.map(item => {
                  const isExpanded = expandedId === item.id;
                  return (
                    <div key={item.id} className="space-y-1">
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="
                          w-full flex items-center justify-between text-left p-2.5
                          bg-zinc-900/40 border border-white/[0.03] hover:border-white/[0.08]
                          rounded-xl transition-all duration-200
                        "
                      >
                        <span className="text-[11px] font-medium text-zinc-300 leading-snug">{item.question}</span>
                        <ChevronDown className={`w-3.5 h-3.5 text-zinc-600 transition-transform ${isExpanded ? 'rotate-180 text-zinc-400' : ''}`} />
                      </button>

                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.18 }}
                            className="overflow-hidden"
                          >
                            <div className="p-3 text-[11px] text-zinc-500 font-mono leading-relaxed bg-[#00FF41]/[0.02] border border-[#00FF41]/10 rounded-lg">
                              {item.answer}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>

              {/* Footer */}
              <div className="p-3 bg-zinc-900/40 border-t border-white/[0.04] text-center">
                <a
                  href="https://github.com/aadi230763/CODE-JANITOR"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] text-zinc-600 hover:text-zinc-400 font-mono transition-colors"
                >
                  GitHub Documentation
                </a>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
