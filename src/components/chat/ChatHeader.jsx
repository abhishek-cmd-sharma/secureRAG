import React, { useState, useRef, useEffect } from 'react';
import { Menu, Plus, FileText, ChevronDown, Check, Sun, Moon, Cpu } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AstrixLogo } from '../ui/AstrixLogo';

export function ChatHeader({
  title,
  onOpenMobileSidebar,
  onNewChat,
  authorizedDocs = [],
  selectedDocScope,
  onSelectDocScope
}) {
  const { theme, toggleTheme, isBackendConnected, backendHealth } = useApp();
  const [scopeMenuOpen, setScopeMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    function handleOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setScopeMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const selectedDoc = authorizedDocs.find(
    d => (d.id || d._id) === selectedDocScope
  );

  const scopeLabel = selectedDocScope === 'all'
    ? `All Docs (${authorizedDocs.length})`
    : selectedDoc
      ? (selectedDoc.name || selectedDoc.title)
      : 'Scoped Doc';

  const modelName = backendHealth?.subsystems?.gemini?.model || null;
  const healthStatus = backendHealth?.status; // 'healthy' | 'degraded' | undefined

  return (
    <header
      className="shrink-0 border-b border-slate-200 dark:border-[rgba(148,163,184,0.14)] bg-[#FFFFFF] dark:bg-[#0B1020]/90 backdrop-blur-md px-3 sm:px-5"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="h-14 flex items-center justify-between gap-2">
        {/* Left: Mobile drawer + Brand / Active Title */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="lg:hidden p-2 rounded-xl text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer"
            aria-label="Open conversation sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>

          <AstrixLogo size="xs" rounded="rounded-lg" className="lg:hidden" />

          <div className="min-w-0">
            <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate max-w-[150px] sm:max-w-xs block">
              {title || 'ASTRIX AI'}
            </span>
          </div>

          {/* Real Model & Connection Indicators (only shown from real /api/health data) */}
          {modelName && (
            <span
              className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-[#11182A] border border-slate-200 dark:border-[rgba(148,163,184,0.14)] text-[#64748B] dark:text-[#9BA8C7]"
              title={`Active Gemini model: ${modelName}`}
            >
              <Cpu className="w-3 h-3 text-[#26D9E8]" />
              <span>{modelName}</span>
            </span>
          )}

          {backendHealth && (
            <span
              className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-[#151C2F] border border-slate-200 dark:border-slate-700/70 text-[#64748B] dark:text-[#94A3B8]"
              title={`Backend status: ${healthStatus || (isBackendConnected ? 'connected' : 'offline')}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  healthStatus === 'healthy'
                    ? 'bg-emerald-500'
                    : healthStatus === 'degraded'
                      ? 'bg-amber-400'
                      : 'bg-rose-500'
                }`}
              />
              <span className="capitalize">{healthStatus || 'connected'}</span>
            </span>
          )}
        </div>

        {/* Right: Document Scope, Theme Toggle, Mobile New Chat */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setScopeMenuOpen(prev => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-[#11182A] border border-slate-200 dark:border-[rgba(148,163,184,0.14)] text-[#0F172A] dark:text-[#F5F7FF] hover:bg-slate-200/70 dark:hover:bg-[#151D31] transition-colors cursor-pointer max-w-[160px] sm:max-w-[190px]"
              title="Select document context scope"
            >
              <FileText className="w-3.5 h-3.5 text-[#3978F6] shrink-0" />
              <span className="truncate">{scopeLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8] shrink-0" />
            </button>

            {scopeMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-64 max-h-72 overflow-y-auto bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg py-1.5 z-40 animate-message-in">
                <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                  Document Context
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectDocScope('all');
                    setScopeMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] cursor-pointer"
                >
                  <span>All Documents ({authorizedDocs.length})</span>
                  {selectedDocScope === 'all' && <Check className="w-3.5 h-3.5 text-[#3978F6]" />}
                </button>
                {authorizedDocs.map(doc => {
                  const docId = doc.id || doc._id;
                  const active = selectedDocScope === docId;
                  return (
                    <button
                      key={docId}
                      type="button"
                      onClick={() => {
                        onSelectDocScope(docId);
                        setScopeMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] cursor-pointer"
                    >
                      <span className="truncate">{doc.name || doc.title}</span>
                      {active && <Check className="w-3.5 h-3.5 text-[#3978F6] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-xl text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer"
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onNewChat}
            className="lg:hidden p-2 rounded-xl text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer"
            aria-label="New Chat"
            title="New Chat"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </div>
    </header>
  );
}
