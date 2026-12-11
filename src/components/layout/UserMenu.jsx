import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import {
  Settings,
  LogOut,
  Sun,
  Moon,
  ChevronUp,
  FileText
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
          } bg-white dark:bg-zinc-900 border border-[#E5E7EB] dark:border-zinc-800 rounded-xl shadow-lg py-1.5 z-50 animate-message-in`}
        >
          {/* User Identity Header */}
          <div className="px-3 py-2 border-b border-[#E5E7EB] dark:border-zinc-800">
            <p className="text-xs font-semibold text-[#202123] dark:text-zinc-100 truncate">
              {currentUser?.name}
            </p>
            <p className="text-[11px] text-[#6B7280] dark:text-zinc-400 truncate">
              {currentUser?.email}
            </p>
          </div>

          {/* Primary Actions */}
          <div className="py-1">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-full flex items-center justify-between px-3 py-2 text-xs text-[#202123] dark:text-zinc-200 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-500" />
                ) : (
                  <Moon className="w-4 h-4 text-[#6B7280]" />
                )}
                <span>Theme: {theme === 'dark' ? 'Dark' : 'Light'}</span>
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F4F4F5] dark:bg-zinc-800 text-[#6B7280] dark:text-zinc-400">
                Switch
              </span>
            </button>

            <button
              type="button"
              onClick={() => goTo('/settings')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#202123] dark:text-zinc-200 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[#6B7280] dark:text-zinc-400" />
              <span>Settings & AI Memory</span>
            </button>

            <button
              type="button"
              onClick={() => goTo('/documents')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#202123] dark:text-zinc-200 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <FileText className="w-4 h-4 text-[#6B7280] dark:text-zinc-400" />
              <span>Document Library</span>
            </button>
          </div>

          {/* Logout */}
          <div className="pt-1 border-t border-[#E5E7EB] dark:border-zinc-800">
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

      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        className={`w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-[#ECECEE] dark:hover:bg-zinc-800/80 transition-colors cursor-pointer ${
          collapsed ? 'justify-center' : ''
        }`}
        title={collapsed ? currentUser?.name : 'Account & settings'}
      >
        {currentUser?.avatar ? (
          <img
            src={currentUser.avatar}
            alt={currentUser?.name || 'User'}
            className="w-8 h-8 rounded-full object-cover shrink-0 border border-[#E5E7EB] dark:border-zinc-700"
          />
        ) : (
          <div className="w-8 h-8 rounded-full bg-[#2563EB] text-white text-xs font-semibold flex items-center justify-center shrink-0">
            {(currentUser?.name || 'U').charAt(0).toUpperCase()}
          </div>
        )}
        {!collapsed && (
          <>
            <div className="flex-1 min-w-0 text-left">
              <p className="text-xs font-medium text-[#202123] dark:text-zinc-100 truncate">
                {currentUser?.name}
              </p>
              <p className="text-[11px] text-[#6B7280] dark:text-zinc-400 truncate">
                {currentUser?.email}
              </p>
            </div>
            <ChevronUp
              className={`w-4 h-4 text-[#6B7280] dark:text-zinc-400 transition-transform ${
                open ? 'rotate-180' : ''
              }`}
            />
          </>
        )}
      </button>
    </div>
  );
}
