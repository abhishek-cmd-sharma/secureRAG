import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import {
  Settings,
  LogOut,
  Sun,
  Moon,
  ChevronUp,
  FileText,
  Brain,
  ListChecks
} from 'lucide-react';

export function UserMenu({ collapsed = false, onNavigate }) {
  const { currentUser, logout, theme, toggleTheme } = useApp();
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    function handleClickOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const goTo = (path) => {
    setOpen(false);
    navigate(path);
    onNavigate?.();
  };

  const handleLogout = async () => {
    setOpen(false);
    await logout();
    navigate('/login');
  };

  return (
    <div ref={menuRef} className="relative">
      {open && (
        <div
          className={`absolute bottom-full mb-2 ${
            collapsed ? 'left-0 w-64' : 'left-0 right-0'
          } bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg py-1.5 z-50 animate-message-in`}
        >
          <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800">
            <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
              {currentUser?.name}
            </p>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
              {currentUser?.email}
            </p>
          </div>

          <div className="py-1">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-full flex items-center justify-between px-3 py-2 text-xs text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-[#64748B]" />
                )}
                <span>Theme: {theme === 'dark' ? 'Dark' : 'Light'}</span>
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[#64748B] dark:text-[#94A3B8]">
                Switch
              </span>
            </button>

            <button
              type="button"
              onClick={() => goTo('/documents')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer"
            >
              <FileText className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8]" />
              <span>My Documents</span>
            </button>

            <button
              type="button"
              onClick={() => goTo('/memory')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer"
            >
              <Brain className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8]" />
              <span>AI Memory</span>
            </button>

            <button
              type="button"
              onClick={() => goTo('/tasks')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer"
            >
              <ListChecks className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8]" />
              <span>Research &amp; Tasks</span>
            </button>

            <button
              type="button"
              onClick={() => goTo('/settings')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8]" />
              <span>Settings</span>
            </button>
          </div>

          <div className="pt-1 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        className={`w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer ${
          collapsed ? 'justify-center' : ''
        }`}
        title={collapsed ? currentUser?.name : 'Account & settings'}
      >
        {currentUser?.avatar ? (
          <img
            src={currentUser.avatar}
            alt={currentUser?.name || 'User'}
            className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
          />
        ) : (
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#3978F6] to-[#8B5CF6] text-white text-xs font-semibold flex items-center justify-center shrink-0">
            {(currentUser?.name || 'U').charAt(0).toUpperCase()}
          </div>
        )}
        {!collapsed && (
          <>
            <div className="flex-1 min-w-0 text-left">
              <p className="text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">
                {currentUser?.name}
              </p>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                {currentUser?.email}
              </p>
            </div>
            <ChevronUp
              className={`w-4 h-4 text-[#64748B] dark:text-[#94A3B8] transition-transform ${
                open ? 'rotate-180' : ''
              }`}
            />
          </>
        )}
      </button>
    </div>
  );
}
