import React from 'react';

export function SettingsLayout({
  title = 'Settings',
  subtitle = 'Manage your account, AI memory, theme, and preferences.',
  tabs = [],
  activeTab,
  onTabChange,
  footerAction,
  children
}) {
  return (
    <div className="space-y-6 animate-message-in">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
        <h1 className="text-xl font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{title}</h1>
        <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">{subtitle}</p>
      </div>

      <div className="flex flex-col md:flex-row gap-6">
        <nav className="w-full md:w-56 shrink-0 space-y-1">
          <div className="flex md:flex-col gap-1 overflow-x-auto pb-2 md:pb-0">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-slate-100 dark:bg-[#151C2F] text-[#0F172A] dark:text-[#F8FAFC] font-semibold'
                      : 'text-[#64748B] dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#151C2F]/60 hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#3978F6]' : ''}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {footerAction && (
            <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 hidden md:block">
              {footerAction}
            </div>
          )}
        </nav>

        <div className="flex-1 min-w-0">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 sm:p-6">
            {children}
          </div>
          {footerAction && (
            <div className="mt-4 md:hidden">{footerAction}</div>
          )}
        </div>
      </div>
    </div>
  );
}
