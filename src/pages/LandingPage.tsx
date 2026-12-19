import { useState } from 'react';
import {
  ArrowRight,
  BrainCircuit,
  Building2,
  Database,
  Lock,
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserCheck,
  Layers,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useTheme } from '../context/ThemeContext';
import type { SystemHealthResponse } from '../services/apiClient';
import type { PortalType } from '../types/domain';

interface LandingPageProps {
  onNavigate: (route: string) => void;
  isAuthenticated: boolean;
  activePortal: PortalType;
  health: SystemHealthResponse | null;
}

export function LandingPage({
  onNavigate,
  isAuthenticated,
  activePortal,
  health,
}: LandingPageProps) {
  const { theme, setTheme } = useTheme();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [archImgFailed, setArchImgFailed] = useState(false);

  const activeWorkspaceRoute =
    activePortal === 'super_admin'
      ? '/mainadmin/home'
      : activePortal === 'business'
      ? '/business/dashboard'
      : '/customer/home';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Three-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0 font-display"
          >
            MemoryDesk AI
          </a>

          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
            aria-label="Primary Navigation"
          >
            <a
              href="#portals"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Portals
            </a>
            <a
              href="#architecture"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
            <a
              href="#lifecycle"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Memory Loop
            </a>
            <a
              href="#security"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() =>
                onNavigate(isAuthenticated ? activeWorkspaceRoute : '/business/login')
              }
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0 shadow-sm transition-colors"
            >
              {isAuthenticated ? 'Open Workspace' : 'Business Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="hero-ambient-glow border-b border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-18 lg:pb-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-6 flex flex-col justify-center"
              >
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400 tracking-wide mb-3">
                  Multi-Business Customer Support · Powered by Hindsight &amp; Google Gemini
                </p>
                <h1
                  className="text-4xl lg:text-5xl font-bold tracking-tight text-slate-950 dark:text-white leading-[1.12]"
                  style={{ textWrap: 'balance' }}
                >
                  Your AI Support Agent That Never Forgets.
                </h1>
                <p className="mt-5 text-base lg:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                  MemoryDesk AI equips independent businesses and their customers with isolated
                  persistent Hindsight memory banks, human-reviewed AI drafting, real-time inbox
                  collaboration, and end-to-end support ticket tracking.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('/business/register')}
                    className="group inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shadow-sm transition-colors"
                  >
                    Register Your Business
                    <ArrowRight
                      className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/customer/login')}
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap transition-colors"
                  >
                    Customer Support Login
                  </button>
                </div>

                <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                    <span>
                      Hindsight Engine{' '}
                      {health?.hindsight.healthy
                        ? `Connected (v${health.hindsight.version || '1.3.2'})`
                        : 'Initializing'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Per-Business Tenant Isolation</span>
                    <span aria-hidden="true">·</span>
                    <span>Strict Customer Privacy</span>
                  </div>

                  {/* Clean segmented theme switcher */}
                  <div
                    className="inline-flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                    role="group"
                    aria-label="Color theme"
                  >
                    <button
                      type="button"
                      onClick={() => setTheme('light')}
                      aria-label="Light theme"
                      className={`p-1.5 rounded-md transition-colors ${
                        theme === 'light'
                          ? 'bg-slate-100 text-slate-900'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme('dark')}
                      aria-label="Dark theme"
                      className={`p-1.5 rounded-md transition-colors ${
                        theme === 'dark'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme('system')}
                      aria-label="System theme"
                      className={`p-1.5 rounded-md transition-colors ${
                        theme === 'system'
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.42, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-6"
              >
                <div className="group relative h-full min-h-[320px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 shadow-md">
                  {!heroImgFailed ? (
                    <img
                      src="/src/assets/images/hero_memorydesk_workspace_1797528961787.jpg"
                      alt="MemoryDesk AI multi-tenant support operations workspace"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full min-h-[320px] bg-gradient-to-br from-slate-900 via-blue-950 to-slate-950 flex flex-col items-center justify-center p-8 text-center">
                      <BrainCircuit className="w-12 h-12 text-blue-400 mb-3" aria-hidden="true" />
                      <p className="text-sm font-semibold text-white">
                        MemoryDesk AI Operations Workspace
                      </p>
                      <p className="text-xs text-slate-300 mt-1 max-w-sm">
                        Dedicated Hindsight memory banks isolated per business and customer
                      </p>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent flex items-end p-6 pointer-events-none">
                    <div className="text-white">
                      <p className="text-xs font-mono text-blue-200">
                        per-business tenant isolation · hindsight recall + reflect
                      </p>
                      <p className="mt-1 text-sm font-medium text-white">
                        Continuous support intelligence across AI chat, unified inbox, and tickets
                      </p>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Dedicated Portals Section */}
        <section id="portals" className="max-w-7xl mx-auto px-6 py-16">
          <div className="max-w-2xl mb-10">
            <h2 className="text-2xl lg:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
              Choose your MemoryDesk AI portal
            </h2>
            <p className="mt-2.5 text-base text-slate-600 dark:text-slate-300">
              Separate authenticated experiences for businesses managing support operations and
              customers seeking fast, contextual resolution.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.28 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-7 flex flex-col justify-between gap-6"
            >
              <div>
                <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 flex items-center justify-center mb-4">
                  <Building2 className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-xl font-bold text-slate-950 dark:text-white font-display">
                  Business Workspace
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Register your organization for Super Admin approval, invite authorized support
                  agents, manage customer inbox conversations, track support tickets across seven
                  lifecycle stages, and review AI-suggested replies powered by Hindsight.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onNavigate('/business/login')}
                  className="px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap transition-colors"
                >
                  Business Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/business/register')}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap transition-colors"
                >
                  Register Business
                </button>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.28, delay: 0.06 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-7 flex flex-col justify-between gap-6"
            >
              <div>
                <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mb-4">
                  <UserCheck className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-xl font-bold text-slate-950 dark:text-white font-display">
                  Customer Support Portal
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Connect to approved businesses via directory discovery or invite code, chat with an
                  AI support agent that remembers your prior troubleshooting steps, submit support
                  requests, and track ticket progress in real time.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onNavigate('/customer/login')}
                  className="px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-800 rounded-lg whitespace-nowrap transition-colors"
                >
                  Customer Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/customer/register')}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap transition-colors"
                >
                  Create Customer Account
                </button>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Architecture Section */}
        <section
          id="architecture"
          className="bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 py-16"
        >
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.3 }}
            className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center"
          >
            <div className="lg:col-span-5">
              <div className="group rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 aspect-[4/3] shadow-sm">
                {!archImgFailed ? (
                  <img
                    src="/src/assets/images/feature_memory_architecture_1797528962379.jpg"
                    alt="Structured Hindsight memory bank layers and entity knowledge graph"
                    referrerPolicy="no-referrer"
                    onError={() => setArchImgFailed(true)}
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-950 flex flex-col items-center justify-center p-6 text-center text-white">
                    <Database className="w-10 h-10 text-blue-400 mb-2" aria-hidden="true" />
                    <p className="text-xs font-semibold">Hindsight Memory Architecture</p>
                  </div>
                )}
              </div>
            </div>
            <div className="lg:col-span-7">
              <h2 className="text-2xl lg:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
                Persistent memory engineered for multi-tenant customer support
              </h2>
              <p className="mt-4 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                Stateless prompts forget history as soon as a window closes. MemoryDesk AI combines
                Firebase operational storage, server-side Google Gemini reasoning, and official
                Hindsight banks scoped to each business and customer pair.
              </p>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    01. Independent Business Workspaces
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Every approved business operates inside its own Firestore tenant scope, team
                    roster, inbox queue, and isolated customer memory banks.
                  </p>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    02. Human-in-the-Loop Copilot
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Agents review AI-suggested replies, conversation summaries, and ticket actions
                    before committing changes or sending responses.
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Memory Loop Section */}
        <section id="lifecycle" className="max-w-7xl mx-auto px-6 py-16">
          <div className="max-w-2xl">
            <h2 className="text-2xl lg:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
              The four-stage Hindsight support loop
            </h2>
            <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
              Every live customer turn executes real server-side Hindsight retention, recall, and
              reflection operations.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                icon: Database,
                title: '1. Retain',
                desc: 'Captures complaints, prior diagnostics, preferences, and agent resolutions inside the customer bank.',
              },
              {
                icon: BrainCircuit,
                title: '2. Recall',
                desc: 'Queries semantic, keyword, entity, and temporal signals to pull relevant context immediately.',
              },
              {
                icon: RefreshCw,
                title: '3. Reflect',
                desc: 'Synthesizes recurring patterns across multiple conversations so support teams act on root causes.',
              },
              {
                icon: Layers,
                title: '4. Apply',
                desc: 'Grounds Gemini responses and ticket recommendations with verified customer history.',
              },
            ].map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.25, delay: idx * 0.04 }}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6"
                >
                  <Icon className="w-5 h-5 text-blue-700 dark:text-blue-400 mb-3" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.desc}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* Security & Governance Section */}
        <section
          id="security"
          className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-16"
        >
          <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              <Lock className="w-5 h-5 text-slate-800 dark:text-slate-200 mb-3" aria-hidden="true" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Strict Bank &amp; Tenant Isolation
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Every business and customer maps to a server-verified bank identifier. Customers
                only see their own conversations, tickets, and public replies.
              </p>
            </div>
            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              <ShieldCheck
                className="w-5 h-5 text-slate-800 dark:text-slate-200 mb-3"
                aria-hidden="true"
              />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Prompt-Injection &amp; Secret Defense
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Incoming customer messages are sanitized, injection patterns neutralized, and
                embedded keys or payment details redacted before Hindsight retention.
              </p>
            </div>
            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              <ShieldCheck
                className="w-5 h-5 text-slate-800 dark:text-slate-200 mb-3"
                aria-hidden="true"
              />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Governed Business Onboarding
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                New business workspaces require Super Admin verification before activating support
                agents, customer invitations, or AI support channels.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>MemoryDesk AI · Multi-Tenant Customer Support Powered by Hindsight</span>
          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigate('/business/login')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Business Portal
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/customer/login')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Customer Portal
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/mainadmin/login')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Main Admin
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
