import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Bell,
  Gauge,
  KeyRound,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sliders,
  Terminal,
  Users,
  X,
} from 'lucide-react';
import { ChangePasswordModal } from '../../auth/ChangePasswordModal';
import { useAuth } from '../../../context/AuthContext';
import type { AdminRoute } from '../../../types';

interface NavItem {
  id: AdminRoute;
  label: string;
  icon: React.FC<{ className?: string }>;
  badge?: number;
}

interface AdminSidebarProps {
  activeRoute: AdminRoute;
  onSelectRoute: (route: AdminRoute) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  unreadNotifications: number;
  onSwitchToUserChat: () => void;
}

const LumoAdminMark: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
    <polygon
      points="12,2 21,7 21,17 12,22 3,17 3,7"
      stroke="#FF8A45"
      strokeWidth="1.7"
      fill="#111820"
    />
    <polygon points="12,6 17,9 17,15 12,18 7,15 7,9" fill="#FF8A45" fillOpacity="0.18" />
    <circle cx="12" cy="12" r="2.2" fill="#FF8A45" />
  </svg>
);

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  activeRoute,
  onSelectRoute,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  unreadNotifications,
  onSwitchToUserChat,
}) => {
  const { user, logout } = useAuth();
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Overview', icon: Gauge },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'analytics', label: 'Token Analytics', icon: Activity },
    { id: 'chat-history', label: 'Chat History', icon: MessageSquare },
    { id: 'limits', label: 'Limit Management', icon: Sliders },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotifications > 0 ? unreadNotifications : undefined,
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const initials = (user?.fullName || 'AD')
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderInner = (isMobile = false) => (
    <div className="flex flex-col h-full w-[256px] bg-[#151E27] border-r border-[#344252] select-none">
      <div className="h-14 px-4 border-b border-[#344252] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => onSelectRoute('overview')}
          className="flex items-center gap-2.5 text-left focus:outline-none"
        >
          <LumoAdminMark />
          <div>
            <div className="font-display font-bold text-sm tracking-[0.16em] text-[#F4F0E8] leading-none">
              LUMO
            </div>
            <div className="mt-0.5 text-[9.5px] font-mono-num tracking-[0.16em] text-[#FF8A45]">
              ADMIN CONTROL
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={isMobile ? onCloseMobile : onToggleCollapse}
          aria-label={isMobile ? 'Close admin sidebar' : 'Collapse admin sidebar'}
          className="p-1.5 rounded text-[#A6B0BB] hover:text-[#F4F0E8] hover:bg-[#253240] transition-colors"
        >
          {isMobile ? <X className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-2.5 space-y-1" aria-label="Admin navigation">
        <div className="px-2.5 pt-1 pb-1.5 text-[9.5px] font-mono-num uppercase tracking-[0.16em] text-[#728090]">
          CONTROL PLANE
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeRoute === item.id ||
            (activeRoute === 'user-details' && item.id === 'users');

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectRoute(item.id);
                if (isMobile) onCloseMobile();
              }}
              className={`relative w-full flex items-center justify-between px-3 py-2 rounded text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-[#253240] text-[#F4F0E8] border border-[#FF8A45]/45'
                  : 'text-[#A6B0BB] hover:text-[#F4F0E8] hover:bg-[#1C2732] border border-transparent'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] bg-[#FF8A45] rounded-r"
                />
              )}
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`w-4 h-4 ${isActive ? 'text-[#FF8A45]' : 'text-[#A6B0BB]'}`}
                />
                <span>{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className="px-1.5 py-0.5 rounded bg-[#FF5F63] text-[#111820] font-mono-num text-[10px] font-bold">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-[#344252]">
          <div className="px-2.5 pb-1.5 text-[9.5px] font-mono-num uppercase tracking-[0.16em] text-[#728090]">
            WORKSPACE MODE
          </div>
          <button
            type="button"
            onClick={() => {
              onSwitchToUserChat();
              if (isMobile) onCloseMobile();
            }}
            className="w-full flex items-center justify-between px-3 py-2 rounded border border-[#344252] bg-[#111820] hover:border-[#5DD6C0]/60 text-xs text-[#5DD6C0] transition-colors"
          >
            <span className="flex items-center gap-2 font-medium">
              <Terminal className="w-3.5 h-3.5" />
              Open User Chatbot
            </span>
            <span className="text-[9.5px] font-mono-num text-[#A6B0BB]">APP</span>
          </button>
        </div>
      </nav>

      <div className="p-3 border-t border-[#344252] bg-[#111820]/60 space-y-2.5 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded bg-[#253240] border border-[#FF8A45]/50 flex items-center justify-center font-display font-bold text-xs text-[#FF8A45] shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-[#F4F0E8] truncate">
                {user?.fullName}
              </span>
              <span className="text-[9px] font-mono-num px-1.5 py-0.5 rounded bg-[#FF8A45]/15 text-[#FF8A45] border border-[#FF8A45]/30">
                ADMIN
              </span>
            </div>
            <div className="text-[10.5px] font-mono-num text-[#A6B0BB] truncate">
              {user?.email}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setPasswordModalOpen(true)}
            className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded border border-[#344252] bg-[#1C2732] hover:border-[#FF8A45]/50 hover:text-[#FF8A45] text-[10.5px] font-mono-num text-[#A6B0BB] transition-colors"
          >
            <KeyRound className="w-3 h-3" />
            <span>PASSWORD</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded border border-[#344252] bg-[#1C2732] hover:border-[#FF5F63]/50 hover:text-[#FF5F63] text-[10.5px] font-mono-num text-[#A6B0BB] transition-colors"
          >
            <LogOut className="w-3 h-3" />
            <span>SIGN OUT</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 0 : 256 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="hidden lg:block shrink-0 overflow-hidden h-full"
        aria-label="Admin sidebar"
      >
        {renderInner(false)}
      </motion.aside>

      {collapsed && (
        <div className="hidden lg:flex flex-col items-center py-3 px-1.5 bg-[#151E27] border-r border-[#344252] shrink-0">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand admin sidebar"
            className="p-2 rounded text-[#A6B0BB] hover:text-[#FF8A45] hover:bg-[#253240] transition-colors"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 h-full"
            >
              {renderInner(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <ChangePasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
      />
    </>
  );
};
