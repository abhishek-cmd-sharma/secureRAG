import React, { useState } from 'react';
import { Outlet, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ChatbotSidebar } from './ChatbotSidebar';
import { useApp } from '../../context/AppContext';
import { ToastContainer } from '../ui/Toast';
import { Menu, ArrowLeft, Shield, Loader2 } from 'lucide-react';

export function ChatLayout() {
  const { isLoggedIn, isAuthChecking } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  if (isAuthChecking) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-[#FFFFFF] dark:bg-zinc-900 text-[#6B7280] dark:text-zinc-400">
        <Loader2 className="w-6 h-6 animate-spin text-[#2563EB]" />
      </div>
    );
  }

  if (!isLoggedIn) {
    return <Navigate to="/login" replace />;
  }

  const isChatRoute = location.pathname === '/chat' || location.pathname === '/';

  return (
    <div className="h-screen w-full flex overflow-hidden bg-[#FFFFFF] dark:bg-zinc-900 text-[#202123] dark:text-zinc-100 antialiased">
      {/* Collapsible Left Chatbot Sidebar (Desktop & Mobile Drawer) */}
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
            {/* Minimal Sub-page Header */}
            <header
              className="h-14 shrink-0 border-b border-[#E5E7EB] dark:border-zinc-800 bg-[#FFFFFF] dark:bg-zinc-900 px-4 sm:px-6 flex items-center justify-between"
              style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
            >
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  className="lg:hidden p-1.5 rounded-lg text-[#6B7280] dark:text-zinc-400 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800"
                  aria-label="Open menu"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/chat')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280] dark:text-zinc-400 hover:text-[#202123] dark:hover:text-zinc-100 px-2.5 py-1.5 rounded-lg hover:bg-[#F7F7F8] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Chat</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#6B7280] dark:text-zinc-400">
                <Shield className="w-3.5 h-3.5 text-[#2563EB]" />
                <span className="hidden sm:inline">SecureRAG AI</span>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto overscroll-contain bg-[#FFFFFF] dark:bg-zinc-900">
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
