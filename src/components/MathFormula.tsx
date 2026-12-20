import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

export interface MathFormulaProps {
  /** LaTeX expression to render */
  latex: string;
  /** Render in centered block display mode when true; inline when false */
  block?: boolean;
  /** Additional Tailwind / CSS classes */
  className?: string;
}

/**
 * Offline razor-sharp KaTeX LaTeX renderer for General Relativity equations.
 */
export const MathFormula: React.FC<MathFormulaProps> = ({
  latex,
  block = false,
  className = '',
}) => {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        displayMode: block,
        throwOnError: false,
        strict: false,
        trust: false,
      });
    } catch {
      return latex;
    }
  }, [latex, block]);

  if (block) {
    return (
      <div
        className={`custom-scrollbar overflow-x-auto rounded-lg border border-cyan-500/15 bg-slate-900/70 px-3 py-2 text-center ${className}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <span
      className={`inline-block align-baseline ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
