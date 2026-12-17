import React, { useCallback, useEffect, useState } from 'react';
import { AdminHeader } from '../../components/admin/AdminHeader/AdminHeader';
import { AdminSidebar } from '../../components/admin/AdminSidebar/AdminSidebar';
import { adminService } from '../../services/adminService';
import { userService } from '../../services/userService';
import type {
  AdminNotification,
  AdminRoute,
  AdminUserRecord,
  PlatformOverviewResponse,
  UsageRangeFilter,
} from '../../types';
import { ChatHistoryPage } from './ChatHistory/ChatHistoryPage';
import { LimitManagementPage } from './LimitManagement/LimitManagementPage';
import { NotificationsPage } from './Notifications/NotificationsPage';
import { OverviewPage } from './Overview/OverviewPage';
import { AdminSettingsPage } from './Settings/AdminSettingsPage';
import { TokenAnalyticsPage } from './TokenAnalytics/TokenAnalyticsPage';
import { UserDetailsPage } from './UserDetails/UserDetailsPage';
import { UsersPage } from './Users/UsersPage';

interface AdminShellProps {
  onSwitchToUserChat: () => void;
}

const ROUTE_META: Record<AdminRoute, { title: string; subtitle: string }> = {
  overview: {
    title: 'Platform Overview',
    subtitle: 'REAL-TIME INSTRUMENT CLUSTER · MULTI-USER CLAUDE TELEMETRY',
  },
  users: {
    title: 'User Management',
    subtitle: 'REGISTERED SEATS · QUOTA UTILIZATION · ACCOUNT ACCESS CONTROL',
  },
  'user-details': {
    title: 'Individual User Profile',
    subtitle: 'SEAT TELEMETRY · TOKEN ALLOCATION · AUDIT TRAIL',
  },
  analytics: {
    title: 'Token & Budget Analytics',
    subtitle: 'MONTHLY CLAUDE API GOVERNANCE · MODEL-SPECIFIC COSTING',
  },
  'chat-history': {
    title: 'User Chat History Inspector',
    subtitle: 'ISOLATED CONVERSATION TRANSCRIPTS · PER-MESSAGE TOKEN AUDIT',
  },
  limits: {
    title: 'Global Limit Management',
    subtitle: 'PLATFORM CAPACITY POOL · BILLING ROLLOVER · BULK GOVERNANCE',
  },
  notifications: {
    title: 'Alert & Notification Center',
    subtitle: 'THRESHOLD TRIGGERS · BUDGET GUARDS · SECURITY EVENTS',
  },
  settings: {
    title: 'Platform Settings & Audit Log',
    subtitle: 'BUDGET CAP CONFIGURATION · API SECURITY · SYSTEM AUDIT',
  },
};

export const AdminShell: React.FC<AdminShellProps> = ({ onSwitchToUserChat }) => {
  const [activeRoute, setActiveRoute] = useState<AdminRoute>('overview');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [inspectChatUserId, setInspectChatUserId] = useState<string | null>(null);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [range, setRange] = useState<UsageRangeFilter>('30d');
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [overview, setOverview] = useState<PlatformOverviewResponse | null>(null);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const [ov, us, nf] = await Promise.all([
        adminService.getOverview(range),
        userService.listUsers(),
        adminService.getNotifications(),
      ]);
      setOverview(ov);
      setUsers(us.users);
      setNotifications(nf.notifications);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load admin telemetry.');
    } finally {
      setRefreshing(false);
    }
  }, [range]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const openUserProfile = (userId: string) => {
    setSelectedUserId(userId);
    setActiveRoute('user-details');
  };

  const openUserChatHistory = (userId: string) => {
    setInspectChatUserId(userId);
    setActiveRoute('chat-history');
  };

  const meta = ROUTE_META[activeRoute];

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#111820] text-[#F4F0E8]">
      <AdminSidebar
        activeRoute={activeRoute}
        onSelectRoute={setActiveRoute}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        unreadNotifications={unreadCount}
        onSwitchToUserChat={onSwitchToUserChat}
      />

      <div className="flex-1 min-w-0 flex flex-col h-full">
        <AdminHeader
          title={meta.title}
          subtitle={meta.subtitle}
          claudeConfigured={overview?.claudeConfigured ?? false}
          globalApiEnabled={overview?.budget.globalApiEnabled ?? true}
          unreadNotifications={unreadCount}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenNotifications={() => setActiveRoute('notifications')}
          onRefresh={() => void refreshAll()}
          isRefreshing={refreshing}
          activeRoute={activeRoute}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-7xl mx-auto space-y-4">
            {loadError && (
              <div className="rounded border border-[#FF5F63]/50 bg-[#FF5F63]/10 px-4 py-3 text-xs text-[#F4F0E8] flex items-center justify-between gap-3">
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={() => void refreshAll()}
                  className="px-2.5 py-1 rounded border border-[#FF5F63]/40 text-[10.5px] font-mono-num text-[#FF5F63]"
                >
                  RETRY
                </button>
              </div>
            )}

            {activeRoute === 'overview' && (
              <OverviewPage
                overview={overview}
                range={range}
                onRangeChange={setRange}
                onSelectUser={openUserProfile}
                onNavigate={setActiveRoute}
              />
            )}

            {activeRoute === 'users' && (
              <UsersPage
                users={users}
                onRefresh={refreshAll}
                onSelectUser={openUserProfile}
                onNavigateLimits={() => setActiveRoute('limits')}
              />
            )}

            {activeRoute === 'user-details' && selectedUserId && (
              <UserDetailsPage
                userId={selectedUserId}
                maxAllowance={overview?.budget.maxIndividualAllowance ?? 250_000}
                onBack={() => setActiveRoute('users')}
                onInspectChatHistory={openUserChatHistory}
                onGlobalRefresh={refreshAll}
              />
            )}

            {activeRoute === 'analytics' && (
              <TokenAnalyticsPage
                overview={overview}
                users={users}
                range={range}
                onRangeChange={setRange}
                onRefresh={refreshAll}
                onSelectUser={openUserProfile}
              />
            )}

            {activeRoute === 'chat-history' && (
              <ChatHistoryPage users={users} initialUserId={inspectChatUserId} />
            )}

            {activeRoute === 'limits' && (
              <LimitManagementPage
                overview={overview}
                users={users}
                onRefresh={refreshAll}
              />
            )}

            {activeRoute === 'notifications' && (
              <NotificationsPage
                notifications={notifications}
                onRefresh={refreshAll}
                onSelectUser={openUserProfile}
              />
            )}

            {activeRoute === 'settings' && (
              <AdminSettingsPage overview={overview} onRefresh={refreshAll} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
