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
      <div className="border-b border-[#E5E7EB] dark:border-zinc-800 pb-4">
        <h1 className="text-xl font-semibold text-[#202123] dark:text-zinc-100">{title}</h1>
        <p className="text-xs sm:text-sm text-[#6B7280] dark:text-zinc-400 mt-1">{subtitle}</p>
      </div>

      <div className="flex flex-col md:flex-row gap-6">
        {/* Left Tab Navigation */}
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
                      ? 'bg-[#F4F4F5] dark:bg-zinc-800 text-[#202123] dark:text-zinc-100 font-semibold'
                      : 'text-[#6B7280] dark:text-zinc-400 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800/60 hover:text-[#202123] dark:hover:text-zinc-200'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#2563EB] dark:text-blue-400' : ''}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {footerAction && (
            <div className="pt-4 mt-4 border-t border-[#E5E7EB] dark:border-zinc-800 hidden md:block">
              {footerAction}
            </div>
          )}
        </nav>

        {/* Content Panel */}
        <div className="flex-1 min-w-0">
          <div className="rounded-2xl border border-[#E5E7EB] dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 sm:p-6">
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
