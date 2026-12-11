import React, { useState, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { UserMenu } from './UserMenu';
import {
  Shield,
  Plus,
  Search,
  MessageSquare,
  Pencil,
  Trash2,
  Check,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
  Moon,
  LogOut
} from 'lucide-react';

function getDateBucket(isoString) {
  if (!isoString) return 'Today';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Older';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfToday.getDate() - 1);
  const startOf7Days = new Date(startOfToday);
  startOf7Days.setDate(startOfToday.getDate() - 7);

  if (date >= startOfToday) return 'Today';
  if (date >= startOfYesterday) return 'Yesterday';
  if (date >= startOf7Days) return 'Previous 7 Days';
  return 'Older';
}

export function ChatbotSidebar({ collapsed, setCollapsed, mobileOpen, setMobileOpen }) {
  const {
    chatSessions,
    activeSessionId,
    setActiveSessionId,
    createNewSession,
    renameSession,
    deleteSession,
    theme,
    toggleTheme,
    logout
  } = useApp();

  const navigate = useNavigate();
  const location = useLocation();
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chatSessions;
    return chatSessions.filter(s =>
      (s.title || '').toLowerCase().includes(q) ||
      (s.messages || []).some(m => (m.text || '').toLowerCase().includes(q))
    );
  }, [chatSessions, searchQuery]);

  const groupedSessions = useMemo(() => {
    const groups = {
      Today: [],
      Yesterday: [],
      'Previous 7 Days': [],
      Older: []
    };
    for (const session of filteredSessions) {
      const bucket = getDateBucket(session.rawCreatedAt);
      groups[bucket].push(session);
    }
    return groups;
  }, [filteredSessions]);

  const handleNewChat = () => {
    createNewSession();
    if (location.pathname !== '/chat') {
      navigate('/chat');
    }
    setMobileOpen(false);
  };

  const handleSelectSession = (sessionId) => {
    setActiveSessionId(sessionId);
    if (location.pathname !== '/chat') {
      navigate('/chat');
    }
    setMobileOpen(false);
  };

  const startRename = (e, session) => {
    e.stopPropagation();
    setEditingId(session.id);
    setEditTitle(session.title || '');
  };

  const confirmRename = (e, sessionId) => {
    e?.stopPropagation();
    if (editTitle.trim()) {
      renameSession(sessionId, editTitle.trim());
    }
    setEditingId(null);
  };

  const cancelRename = (e) => {
    e?.stopPropagation();
    setEditingId(null);
  };

  const handleDelete = (e, sessionId) => {
    e.stopPropagation();
    deleteSession(sessionId);
  };

  const bucketOrder = ['Today', 'Yesterday', 'Previous 7 Days', 'Older'];

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden backdrop-blur-[1px] transition-opacity"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 flex flex-col bg-[#F7F7F8] dark:bg-zinc-950 border-r border-[#E5E7EB] dark:border-zinc-800/80 transition-all duration-200 ease-out lg:static shrink-0 ${
          collapsed ? 'w-[68px]' : 'w-[272px]'
        } ${mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'}`}
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)'
        }}
      >
        {/* Top Bar: Logo + Collapse */}
        <div className={`h-14 flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-3'} shrink-0`}>
          {!collapsed && (
            <button
              type="button"
              onClick={handleNewChat}
              className="flex items-center gap-2.5 px-1.5 py-1 rounded-lg hover:bg-[#ECECEE] dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
            >
              <div className="w-7 h-7 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4" />
              </div>
              <span className="font-semibold text-sm text-[#202123] dark:text-zinc-100 tracking-tight">
                SecureRAG AI
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="hidden lg:flex items-center justify-center w-8 h-8 rounded-lg text-[#6B7280] dark:text-zinc-400 hover:text-[#202123] dark:hover:text-zinc-100 hover:bg-[#ECECEE] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[#6B7280] hover:text-[#202123] dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-[#ECECEE] dark:hover:bg-zinc-800"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* New Chat + Search */}
        <div className={`px-2.5 space-y-2 shrink-0 ${collapsed ? 'flex flex-col items-center' : ''}`}>
          <button
            type="button"
            onClick={handleNewChat}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium bg-white dark:bg-zinc-900 border border-[#E5E7EB] dark:border-zinc-800 text-[#202123] dark:text-zinc-100 hover:bg-[#ECECEE] dark:hover:bg-zinc-800 transition-colors shadow-2xs cursor-pointer ${
              collapsed ? 'justify-center px-0 w-10 h-10' : ''
            }`}
            title="New Chat"
          >
            <Plus className="w-4 h-4 text-[#2563EB] shrink-0" />
            {!collapsed && <span>New Chat</span>}
          </button>

          {!collapsed && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6B7280] dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search conversations..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white/80 dark:bg-zinc-900/80 border border-[#E5E7EB] dark:border-zinc-800 rounded-lg text-[#202123] dark:text-zinc-100 placeholder:text-[#6B7280] dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#2563EB] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#202123] dark:hover:text-zinc-200"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Grouped Chat History */}
        <div className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
          {collapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              {filteredSessions.slice(0, 8).map(session => {
                const isActive = activeSessionId === session.id && location.pathname === '/chat';
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => handleSelectSession(session.id)}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#ECECEE] dark:bg-zinc-800 text-[#2563EB]'
                        : 'text-[#6B7280] dark:text-zinc-400 hover:bg-[#ECECEE] dark:hover:bg-zinc-800/60'
                    }`}
                    title={session.title}
                  >
                    <MessageSquare className="w-4 h-4" />
                  </button>
                );
              })}
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <p className="text-xs text-[#6B7280] dark:text-zinc-500">
                {searchQuery ? 'No matching conversations.' : 'No conversations yet.'}
              </p>
            </div>
          ) : (
            bucketOrder.map(bucket => {
              const list = groupedSessions[bucket];
              if (!list || list.length === 0) return null;
              return (
                <div key={bucket}>
                  <div className="px-2.5 pb-1 text-[11px] font-medium text-[#6B7280] dark:text-zinc-500">
                    {bucket}
                  </div>
                  <div className="space-y-0.5">
                    {list.map(session => {
                      const isActive = activeSessionId === session.id && location.pathname === '/chat';
                      const isEditing = editingId === session.id;
                      return (
                        <div
                          key={session.id}
                          onClick={() => !isEditing && handleSelectSession(session.id)}
                          className={`group flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-[#ECECEE] dark:bg-zinc-800 text-[#202123] dark:text-zinc-100 font-medium'
                              : 'text-[#202123]/85 dark:text-zinc-300 hover:bg-[#ECECEE]/70 dark:hover:bg-zinc-800/50'
                          }`}
                        >
                          {isEditing ? (
                            <div
                              className="flex-1 flex items-center gap-1 min-w-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="text"
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') confirmRename(e, session.id);
                                  if (e.key === 'Escape') cancelRename(e);
                                }}
                                autoFocus
                                className="flex-1 min-w-0 px-1.5 py-0.5 text-xs bg-white dark:bg-zinc-900 border border-[#2563EB] rounded outline-none text-[#202123] dark:text-zinc-100"
                              />
                              <button
                                type="button"
                                onClick={(e) => confirmRename(e, session.id)}
                                className="p-0.5 text-emerald-600 hover:text-emerald-700"
                                title="Save"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={cancelRename}
                                className="p-0.5 text-[#6B7280] hover:text-[#202123]"
                                title="Cancel"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <span className="flex-1 truncate">{session.title || 'New Chat'}</span>
                              <div
                                className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                                  isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => startRename(e, session)}
                                  className="p-1 rounded text-[#6B7280] dark:text-zinc-400 hover:text-[#202123] dark:hover:text-zinc-100 hover:bg-white/70 dark:hover:bg-zinc-700"
                                  title="Rename conversation"
                                  aria-label="Rename conversation"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => handleDelete(e, session.id)}
                                  className="p-1 rounded text-[#6B7280] dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-white/70 dark:hover:bg-zinc-700"
                                  title="Delete conversation"
                                  aria-label="Delete conversation"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Bottom Section: Quick Actions + User Profile */}
        <div className="p-2 border-t border-[#E5E7EB] dark:border-zinc-800/80 space-y-1 shrink-0">
          {!collapsed && (
            <div className="flex items-center gap-1 px-1 pb-1">
              <button
                type="button"
                onClick={() => {
                  navigate('/settings');
                  setMobileOpen(false);
                }}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  location.pathname === '/settings'
                    ? 'bg-[#ECECEE] dark:bg-zinc-800 text-[#202123] dark:text-zinc-100'
                    : 'text-[#6B7280] dark:text-zinc-400 hover:bg-[#ECECEE] dark:hover:bg-zinc-800/70 hover:text-[#202123] dark:hover:text-zinc-100'
                }`}
                title="Settings"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="p-1.5 rounded-lg text-[#6B7280] dark:text-zinc-400 hover:bg-[#ECECEE] dark:hover:bg-zinc-800/70 hover:text-[#202123] dark:hover:text-zinc-100 transition-colors cursor-pointer"
                title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-500" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/login');
                }}
                className="p-1.5 rounded-lg text-[#6B7280] dark:text-zinc-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                title="Log out"
                aria-label="Log out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <UserMenu collapsed={collapsed} onNavigate={() => setMobileOpen(false)} />
        </div>
      </aside>
    </>
  );
}
