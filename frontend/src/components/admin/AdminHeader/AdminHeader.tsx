import React from 'react';
import { Bell, Menu, RefreshCw } from 'lucide-react';
import type { AdminRoute } from '../../../types';

interface AdminHeaderProps {
  title: string;
  subtitle: string;
  claudeMode: 'live' | 'mock';
  globalApiEnabled?: boolean;
  unreadNotifications: number;
  onOpenMobileMenu: () => void;
  onOpenNotifications: () => void;
  onRefresh: () => void;
  isRefreshing?: boolean;
  activeRoute: AdminRoute;
}

export const AdminHeader: React.FC<AdminHeaderProps> = ({
  title,
  subtitle,
  claudeMode,
  globalApiEnabled = true,
  unreadNotifications,
  onOpenMobileMenu,
  onOpenNotifications,
  onRefresh,
  isRefreshing = false,
}) => {
  return (
    <header className="h-14 shrink-0 border-b border-[#344252] bg-[#151E27]/85 backdrop-blur-sm px-4 sm:px-6 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open admin menu"
          className="lg:hidden p-2 rounded border border-[#344252] bg-[#1C2732] text-[#A6B0BB] hover:text-[#F4F0E8]"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="min-w-0">
          <h1 className="font-display font-semibold text-sm sm:text-base tracking-tight text-[#F4F0E8] truncate">
            {title}
          </h1>
          <p className="text-[10.5px] font-mono-num text-[#A6B0BB] truncate">{subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {/* Global API Status */}
        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#111820] border border-[#344252] text-[10.5px] font-mono-num">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              globalApiEnabled ? 'bg-[#5DD6C0]' : 'bg-[#FF5F63]'
            }`}
          />
          <span className={globalApiEnabled ? 'text-[#5DD6C0]' : 'text-[#FF5F63]'}>
            {globalApiEnabled ? 'API ONLINE' : 'API PAUSED'}
          </span>
        </div>

        {/* Claude Engine Mode Badge */}
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#111820] border border-[#344252] text-[10.5px] font-mono-num">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              claudeMode === 'live' ? 'bg-[#5DD6C0]' : 'bg-[#FFC46B]'
            }`}
          />
          <span className="text-[#A6B0BB]">
            {claudeMode === 'live' ? 'CLAUDE LIVE' : 'DEV MOCK MODE'}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh telemetry"
          title="Refresh telemetry"
          className="p-2 rounded border border-[#344252] bg-[#1C2732] text-[#A6B0BB] hover:text-[#F4F0E8] hover:border-[#FF8A45]/50 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#FF8A45]' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label="Open notifications"
          className="relative p-2 rounded border border-[#344252] bg-[#1C2732] text-[#A6B0BB] hover:text-[#F4F0E8] hover:border-[#FF8A45]/50 transition-colors"
        >
          <Bell className="w-4 h-4" />
          {unreadNotifications > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-sm bg-[#FF5F63] text-[#111820] font-mono-num text-[10px] font-bold flex items-center justify-center">
              {unreadNotifications}
            </span>
          )}
        </button>
      </div>
    </header>
  );
};
