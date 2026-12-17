import { useEffect, useRef, useState } from 'react';

export function useAnimatedNumber(target: number, durationMs: number = 480): number {
  const [displayValue, setDisplayValue] = useState<number>(target);
  const startValueRef = useRef<number>(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = startValueRef.current;
    const to = target;
    if (from === to) return;

    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(from + (to - from) * eased);
      setDisplayValue(current);

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        startValueRef.current = to;
      }
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      startValueRef.current = target;
    };
  }, [target, durationMs]);

  return displayValue;
}
