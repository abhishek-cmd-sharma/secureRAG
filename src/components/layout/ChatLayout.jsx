import React, { useState } from 'react';
import { Outlet, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ChatbotSidebar } from './ChatbotSidebar';
import { useApp } from '../../context/AppContext';
import { ToastContainer } from '../ui/Toast';
import { Menu, ArrowLeft, Loader2, Sun, Moon } from 'lucide-react';
import { AstrixLogo } from '../ui/AstrixLogo';

export function ChatLayout() {
  const { isLoggedIn, isAuthChecking, theme, toggleTheme } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  if (isAuthChecking) {
    return (
      <div className="h-[100dvh] w-full flex items-center justify-center bg-[#F8FAFC] dark:bg-[#080B16] text-[#64748B] dark:text-[#9BA8C7]">
        <Loader2 className="w-6 h-6 animate-spin text-[#4385FF]" />
      </div>
    );
  }

  if (!isLoggedIn) {
    return <Navigate to="/login" replace />;
  }

  const isChatRoute = location.pathname === '/chat' || location.pathname === '/';

  return (
    <div className="h-[100dvh] w-full flex overflow-hidden bg-[#F8FAFC] dark:bg-[#0D1220] text-[#0F172A] dark:text-[#F5F7FF] antialiased transition-colors duration-200">
      {/* Collapsible Left Sidebar */}
      <ChatbotSidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
      />

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {isChatRoute ? (
          <Outlet context={{ openMobileSidebar: () => setMobileOpen(true) }} />
        ) : (
          <>
            {/* Sub-page Header */}
            <header
              className="shrink-0 border-b border-slate-200 dark:border-[rgba(148,163,184,0.14)] bg-[#FFFFFF] dark:bg-[#0B1020]/95 px-4 sm:px-6"
              style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
            >
              <div className="h-14 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMobileOpen(true)}
                    className="lg:hidden p-1.5 rounded-xl text-[#64748B] dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#151C2F]"
                    aria-label="Open menu"
                  >
                    <Menu className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/chat')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] px-2.5 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Chat</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="p-2 rounded-xl text-[#64748B] dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer"
                    aria-label="Toggle theme"
                  >
                    {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
                  </button>
                  <div className="flex items-center gap-2 text-xs">
                    <AstrixLogo size="xs" rounded="rounded-md" />
                    <span className="hidden sm:inline font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      ASTRIX AI
                    </span>
                  </div>
                </div>
              </div>
            </header>

            <div
              className="flex-1 overflow-y-auto overscroll-contain bg-[#F8FAFC] dark:bg-[#080B16]"
              style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            >
              <main className="p-4 sm:p-6 lg:p-8 max-w-5xl w-full mx-auto">
                <Outlet context={{ openMobileSidebar: () => setMobileOpen(true) }} />
              </main>
            </div>
          </>
        )}
      </div>

      <ToastContainer />
    </div>
  );
}
