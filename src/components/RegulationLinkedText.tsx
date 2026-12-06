import React from 'react';

interface RegulationLinkedTextProps {
  text: string;
  onSelectRegulation: (section: string) => void;
  linkClassName?: string;
}

const REGULATION_REGEX =
  /(Regulation\s+\d+(?:\(\w+\))?|Reg\.\s*\d+(?:\(\w+\))?|First\s+Schedule|Second\s+Schedule)/gi;

function normalizeCitation(raw: string): string {
  return raw.replace(/^Reg\.\s*/i, 'Regulation ');
}

export const RegulationLinkedText: React.FC<RegulationLinkedTextProps> = ({
  text,
  onSelectRegulation,
  linkClassName = 'text-[var(--accent-ink)] hover:text-[var(--ink-primary)] underline decoration-[var(--accent-primary)]/45 dark:decoration-emerald-400/50 decoration-[1.5px] underline-offset-[3px] font-semibold tabular-nums cursor-pointer',
}) => {
  const parts = text.split(REGULATION_REGEX);

  return (
    <>
      {parts.map((part, idx) => {
        if (
          /^(?:Regulation\s+\d+(?:\(\w+\))?|Reg\.\s*\d+(?:\(\w+\))?|First\s+Schedule|Second\s+Schedule)$/i.test(
            part
          )
        ) {
          const normalized = normalizeCitation(part);
          return (
            <span
              key={`${part}-${idx}`}
              role="button"
              tabIndex={0}
              onClick={() => onSelectRegulation(normalized)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectRegulation(normalized);
                }
              }}
              className={`inline whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-xs ${linkClassName}`}
            >
              {part}
            </span>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
};
