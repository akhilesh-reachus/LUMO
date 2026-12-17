import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Bell, CheckCheck, ShieldAlert, X } from 'lucide-react';
import { adminService } from '../../../services/adminService';
import type { AdminNotification } from '../../../types';
import { formatConversationTimestamp } from '../../../utils/dateGrouping';

interface NotificationsPageProps {
  notifications: AdminNotification[];
  onRefresh: () => Promise<void>;
  onSelectUser: (userId: string) => void;
}

type FilterType = 'all' | 'user' | 'budget' | 'security';

export const NotificationsPage: React.FC<NotificationsPageProps> = ({
  notifications,
  onRefresh,
  onSelectUser,
}) => {
  const [filter, setFilter] = useState<FilterType>('all');

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'all') return true;
      if (filter === 'user') return n.type.startsWith('user_');
      if (filter === 'budget') return n.type.startsWith('budget');
      if (filter === 'security')
        return n.type === 'suspended_access' || n.type === 'api_failure';
      return true;
    });
  }, [notifications, filter]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-4">
      <div className="rounded bg-[#1C2732] border border-[#344252] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded bg-[#111820] border border-[#344252] p-0.5">
            {(
              [
                { id: 'all', label: 'All Alerts' },
                { id: 'user', label: 'User Thresholds' },
                { id: 'budget', label: 'Budget Alerts' },
                { id: 'security', label: 'Access & API' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-2.5 py-1 rounded-[2px] text-[10.5px] font-mono-num transition-colors ${
                  filter === f.id
                    ? 'bg-[#FF8A45] text-[#111820] font-semibold'
                    : 'text-[#A6B0BB] hover:text-[#F4F0E8]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <span className="text-[10.5px] font-mono-num px-2 py-1 rounded bg-[#111820] border border-[#344252] text-[#A6B0BB]">
            {unreadCount} UNREAD
          </span>
        </div>

        <button
          type="button"
          disabled={unreadCount === 0}
          onClick={async () => {
            await adminService.markAllNotificationsRead();
            await onRefresh();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#344252] bg-[#151E27] hover:border-[#5DD6C0] text-xs font-mono-num text-[#5DD6C0] disabled:opacity-40"
        >
          <CheckCheck className="w-3.5 h-3.5" />
          MARK ALL READ
        </button>
      </div>

      <div className="space-y-2">
        {filtered.length === 0 ? (
          <div className="rounded bg-[#1C2732] border border-[#344252] p-10 text-center text-xs font-mono-num text-[#728090]">
            No active alerts in this category.
          </div>
        ) : (
          filtered.map((n) => {
            const isCrit = n.severity === 'critical';
            const isWarn = n.severity === 'warning';
            return (
              <motion.div
                key={n.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className={`rounded border p-4 flex items-start justify-between gap-3 transition-colors ${
                  n.isRead
                    ? 'bg-[#151E27] border-[#344252]/70'
                    : 'bg-[#1C2732] border-[#FF8A45]/45'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`p-2 rounded border shrink-0 ${
                      isCrit
                        ? 'bg-[#FF5F63]/15 border-[#FF5F63]/40 text-[#FF5F63]'
                        : isWarn
                        ? 'bg-[#FFC46B]/15 border-[#FFC46B]/40 text-[#FFC46B]'
                        : 'bg-[#5DD6C0]/15 border-[#5DD6C0]/40 text-[#5DD6C0]'
                    }`}
                  >
                    {isCrit ? (
                      <ShieldAlert className="w-4 h-4" />
                    ) : isWarn ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : (
                      <Bell className="w-4 h-4" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-semibold text-sm text-[#F4F0E8]">
                        {n.title}
                      </span>
                      {!n.isRead && (
                        <span className="text-[9px] font-mono-num px-1.5 py-0.5 rounded bg-[#FF8A45] text-[#111820] font-bold">
                          NEW
                        </span>
                      )}
                      <span className="text-[10px] font-mono-num uppercase text-[#728090]">
                        {n.type}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#A6B0BB] leading-relaxed">{n.message}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[10.5px] font-mono-num text-[#728090]">
                      <span>{formatConversationTimestamp(n.createdAt)}</span>
                      {n.userId && (
                        <button
                          type="button"
                          onClick={() => onSelectUser(n.userId!)}
                          className="text-[#FF8A45] hover:underline"
                        >
                          OPEN USER PROFILE →
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={async () => {
                        await adminService.markNotificationRead(n.id);
                        await onRefresh();
                      }}
                      title="Mark as read"
                      className="px-2 py-1 rounded border border-[#344252] bg-[#111820] text-[10px] font-mono-num text-[#5DD6C0] hover:border-[#5DD6C0]"
                    >
                      READ
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await adminService.dismissNotification(n.id);
                      await onRefresh();
                    }}
                    aria-label="Dismiss notification"
                    className="p-1.5 rounded text-[#728090] hover:text-[#FF5F63]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
};
