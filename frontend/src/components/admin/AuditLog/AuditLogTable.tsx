import React from 'react';
import type { AdminAuditEntry } from '../../../types';
import { formatConversationTimestamp } from '../../../utils/dateGrouping';

interface AuditLogTableProps {
  entries: AdminAuditEntry[];
  emptyMessage?: string;
}

export const AuditLogTable: React.FC<AuditLogTableProps> = ({
  entries,
  emptyMessage = 'No administrative actions recorded yet.',
}) => {
  if (entries.length === 0) {
    return (
      <div className="rounded bg-[#1C2732] border border-[#344252] p-6 text-center text-xs font-mono-num text-[#728090]">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="rounded bg-[#1C2732] border border-[#344252] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-[#151E27] text-[10px] font-mono-num uppercase tracking-wider text-[#A6B0BB]">
            <tr>
              <th className="px-3.5 py-2.5 font-medium">Action</th>
              <th className="px-3.5 py-2.5 font-medium">Admin</th>
              <th className="px-3.5 py-2.5 font-medium">Target</th>
              <th className="px-3.5 py-2.5 font-medium">Transition</th>
              <th className="px-3.5 py-2.5 font-medium text-right">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#344252]/70">
            {entries.map((row) => (
              <tr key={row.id} className="hover:bg-[#253240]/50 transition-colors">
                <td className="px-3.5 py-2.5">
                  <span className="font-mono-num text-[10.5px] px-1.5 py-0.5 rounded bg-[#111820] border border-[#344252] text-[#FF8A45]">
                    {row.action}
                  </span>
                </td>
                <td className="px-3.5 py-2.5 text-[#F4F0E8]">{row.adminName}</td>
                <td className="px-3.5 py-2.5 text-[#A6B0BB]">
                  {row.targetUserName || 'Platform Global'}
                </td>
                <td className="px-3.5 py-2.5 font-mono-num text-[11px]">
                  <span className="text-[#728090]">{row.previousValue || '—'}</span>
                  <span className="mx-1.5 text-[#FF8A45]">→</span>
                  <span className="text-[#5DD6C0]">{row.newValue || '—'}</span>
                </td>
                <td className="px-3.5 py-2.5 font-mono-num text-[#728090] text-right">
                  {formatConversationTimestamp(row.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
