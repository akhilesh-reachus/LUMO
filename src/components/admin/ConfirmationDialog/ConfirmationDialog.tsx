import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmationDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: 'warning' | 'critical';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmationDialog: React.FC<ConfirmationDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'critical',
  onConfirm,
  onCancel,
}) => {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCancel}
            className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16 }}
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded bg-[#1C2732] border border-[#344252] p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`p-2 rounded border ${
                    tone === 'critical'
                      ? 'bg-[#FF5F63]/15 border-[#FF5F63]/40 text-[#FF5F63]'
                      : 'bg-[#FFC46B]/15 border-[#FFC46B]/40 text-[#FFC46B]'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3 className="font-display font-semibold text-sm text-[#F4F0E8]">{title}</h3>
              </div>
              <button
                type="button"
                onClick={onCancel}
                aria-label="Close dialog"
                className="text-[#A6B0BB] hover:text-[#F4F0E8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-3 text-xs text-[#A6B0BB] leading-relaxed">{description}</p>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-3 py-1.5 rounded border border-[#344252] bg-[#151E27] text-xs font-medium text-[#A6B0BB] hover:text-[#F4F0E8]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className={`px-3.5 py-1.5 rounded font-display font-semibold text-xs text-[#111820] ${
                  tone === 'critical'
                    ? 'bg-[#FF5F63] hover:opacity-90'
                    : 'bg-[#FFC46B] hover:opacity-90'
                }`}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
