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
  linkClassName = 'text-[#0B4533] dark:text-emerald-300 hover:text-[#062C20] dark:hover:text-emerald-200 underline decoration-[#0B4533]/40 dark:decoration-emerald-400/50 decoration-[1.5px] underline-offset-[3px] font-semibold cursor-pointer',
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
          return (
            <button
              key={`${part}-${idx}`}
              type="button"
              onClick={() => onSelectRegulation(normalizeCitation(part))}
              className={`inline font-mono text-[0.9em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400 rounded-sm ${linkClassName}`}
            >
              {part}
            </button>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
};
