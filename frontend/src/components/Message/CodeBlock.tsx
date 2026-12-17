import React, { useMemo, useState } from 'react';
import hljs from 'highlight.js';
import { Check, Copy, Terminal } from 'lucide-react';

interface CodeBlockProps {
  language?: string;
  value: string;
}

export const CodeBlock: React.FC<CodeBlockProps> = ({ language, value }) => {
  const [copied, setCopied] = useState(false);

  const highlighted = useMemo(() => {
    try {
      if (language && hljs.getLanguage(language)) {
        return hljs.highlight(value, { language }).value;
      }
      return hljs.highlightAuto(value).value;
    } catch {
      return null;
    }
  }, [language, value]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const lineCount = value.split('\n').length;

  return (
    <div className="my-3 rounded overflow-hidden border border-[#344252] bg-[#0B1016]">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#151E27] border-b border-[#344252]">
        <div className="flex items-center gap-2">
          <Terminal className="w-3 h-3 text-[#FF8A45]" />
          <span className="text-[10.5px] font-mono-num uppercase tracking-wider text-[#A6B0BB]">
            {language || 'plaintext'}
          </span>
          <span className="text-[10px] font-mono-num text-[#728090]">
            {lineCount} {lineCount === 1 ? 'LINE' : 'LINES'}
          </span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code block"
          className="flex items-center gap-1.5 px-2 py-0.5 rounded text-[10.5px] font-mono-num text-[#A6B0BB] hover:text-[#FF8A45] hover:bg-white/[0.05] transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-[#5DD6C0]" />
              <span className="text-[#5DD6C0]">COPIED</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>COPY</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-[12.5px] leading-relaxed font-mono-num">
        {highlighted ? (
          <code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted }} />
        ) : (
          <code className="text-[#F4F0E8]">{value}</code>
        )}
      </pre>
    </div>
  );
};
