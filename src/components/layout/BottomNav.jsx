import React from 'react';
import { NavLink } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import {
  LayoutDashboard,
  MessageSquare,
  FileText,
  FileSpreadsheet,
  Settings,
  Sparkles
} from 'lucide-react';

export function BottomNav() {
  const { currentUser } = useApp();
  const role = currentUser.role;

  const tabs = [
    {
      title: 'Overview',
      path: '/dashboard',
      icon: LayoutDashboard,
      roles: ['Admin', 'Manager']
    },
    {
      title: 'AI Chat',
      path: '/chat',
      icon: MessageSquare,
      roles: ['Admin', 'Manager', 'Employee'],
      highlight: true
    },
    {
      title: 'Documents',
      path: '/documents',
      icon: FileText,
      roles: ['Admin', 'Manager', 'Employee']
    },
    {
      title: 'Audit Logs',
      path: '/audit-logs',
      icon: FileSpreadsheet,
      roles: ['Admin']
    },
    {
      title: 'Settings',
      path: '/settings',
      icon: Settings,
      roles: ['Admin', 'Manager', 'Employee']
    }
  ];

  const visibleTabs = tabs.filter(tab => tab.roles.includes(role));

  return (
    <nav
      className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-lg lg:hidden"
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)'
      }}
      aria-label="Mobile Navigation"
    >
      <div className="flex items-center justify-around h-16 px-1">
        {visibleTabs.map(tab => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.path}
              to={tab.path}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center flex-1 py-1.5 px-1 rounded-xl transition-all relative ${
                  isActive
                    ? 'text-indigo-600 font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div
                    className={`relative p-1 rounded-xl transition-all ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-600'
                        : tab.highlight
                          ? 'text-indigo-500'
                          : 'text-slate-500'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    {tab.highlight && !isActive && (
                      <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
                    )}
                  </div>
                  <span
                    className={`text-[10px] mt-0.5 tracking-tight transition-all ${
                      isActive ? 'font-bold text-indigo-700' : 'font-medium text-slate-500'
                    }`}
                  >
                    {tab.title}
                  </span>
                  {isActive && (
                    <span className="absolute bottom-1 w-6 h-0.5 rounded-full bg-indigo-600" />
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
