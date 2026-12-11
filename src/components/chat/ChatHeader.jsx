import React, { useState, useRef, useEffect } from 'react';
import { Menu, Plus, FileText, ChevronDown, Check } from 'lucide-react';

export function ChatHeader({
  title,
  onOpenMobileSidebar,
  onNewChat,
  authorizedDocs = [],
  selectedDocScope,
  onSelectDocScope
}) {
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

  return (
    <header
      className="h-14 shrink-0 border-b border-[#E5E7EB] dark:border-zinc-800/80 bg-[#FFFFFF] dark:bg-zinc-900 px-3 sm:px-5 flex items-center justify-between gap-3"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2 rounded-lg text-[#6B7280] dark:text-zinc-400 hover:text-[#202123] dark:hover:text-zinc-100 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          aria-label="Open conversation sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        <span className="text-sm font-medium text-[#202123] dark:text-zinc-100 truncate max-w-[180px] sm:max-w-xs">
          {title || 'SecureRAG AI'}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {/* Compact Document Scope Selector */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setScopeMenuOpen(prev => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#F7F7F8] dark:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700 text-[#202123] dark:text-zinc-200 hover:bg-[#ECECEE] dark:hover:bg-zinc-700 transition-colors cursor-pointer max-w-[180px]"
            title="Select document context scope"
          >
            <FileText className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400 shrink-0" />
            <span className="truncate">{scopeLabel}</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
          </button>

          {scopeMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-64 max-h-72 overflow-y-auto bg-white dark:bg-zinc-900 border border-[#E5E7EB] dark:border-zinc-800 rounded-xl shadow-lg py-1.5 z-40 animate-message-in">
              <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-zinc-500">
                <span>Document Context</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectDocScope('all');
                  setScopeMenuOpen(false);
                }}
                className="w-full flex items-center justify-between px-3 py-2 text-xs text-[#202123] dark:text-zinc-200 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span>All Authorized Documents ({authorizedDocs.length})</span>
                {selectedDocScope === 'all' && <Check className="w-3.5 h-3.5 text-[#2563EB]" />}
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
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-[#202123] dark:text-zinc-200 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <span className="truncate">{doc.name || doc.title}</span>
                    {active && <Check className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Mobile New Chat shortcut */}
        <button
          type="button"
          onClick={onNewChat}
          className="lg:hidden p-2 rounded-lg text-[#6B7280] dark:text-zinc-400 hover:text-[#202123] dark:hover:text-zinc-100 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          aria-label="New Chat"
          title="New Chat"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
}
