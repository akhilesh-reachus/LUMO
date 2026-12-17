import React from 'react';

interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  tone?: 'default' | 'orange' | 'mint' | 'warning' | 'critical';
  icon?: React.ReactNode;
  onClick?: () => void;
}

const TONE_TEXT: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'text-[#F4F0E8]',
  orange: 'text-[#FF8A45]',
  mint: 'text-[#5DD6C0]',
  warning: 'text-[#FFC46B]',
  critical: 'text-[#FF5F63]',
};

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  sublabel,
  tone = 'default',
  icon,
  onClick,
}) => {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left rounded bg-[#1C2732] border border-[#344252] p-3.5 transition-colors ${
        onClick ? 'hover:border-[#FF8A45]/60 cursor-pointer' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono-num uppercase tracking-[0.14em] text-[#A6B0BB] truncate">
          {label}
        </span>
        {icon && <span className="text-[#A6B0BB] shrink-0">{icon}</span>}
      </div>
      <div className={`mt-1.5 font-mono-num text-xl font-semibold tracking-tight ${TONE_TEXT[tone]}`}>
        {value}
      </div>
      {sublabel && (
        <div className="mt-1 text-[10.5px] font-mono-num text-[#728090] truncate">
          {sublabel}
        </div>
      )}
    </Wrapper>
  );
};
