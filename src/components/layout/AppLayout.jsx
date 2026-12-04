import React, { useState } from 'react';
import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { BottomNav } from './BottomNav';
import { useApp } from '../../context/AppContext';
import { ToastContainer } from '../ui/Toast';

export function AppLayout() {
  const { isLoggedIn, currentUser } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  if (!isLoggedIn) {
    return <Navigate to="/login" replace />;
  }

  // If Employee lands on root (/ or /dashboard), redirect to /chat
  if (currentUser.role === 'Employee' && (location.pathname === '/' || location.pathname === '/dashboard')) {
    return <Navigate to="/chat" replace />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col antialiased">
      <div className="flex-1 flex overflow-hidden">
        {/* Responsive Collapsible Sidebar (Desktop & Mobile Drawer) */}
        <Sidebar
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          mobileOpen={mobileOpen}
          setMobileOpen={setMobileOpen}
        />

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <Navbar setMobileOpen={setMobileOpen} />
          
          <div className="flex-1 overflow-y-auto overscroll-contain">
            <main className="p-3 sm:p-4 lg:p-6 max-w-7xl w-full mx-auto pb-24 lg:pb-6">
              <Outlet />
            </main>
          </div>
        </div>
      </div>

      {/* Dynamic Bottom Navigation Bar for Mobile */}
      <BottomNav />

      {/* Global Toast Notifications */}
      <ToastContainer />
    </div>
  );
}
