import React from 'react';
import { parseFormattedBlocks, type InlineToken } from '../utils/formatText';

interface FormattedMessageProps {
  text: string;
  className?: string;
  inverted?: boolean;
}

function renderInlineTokens(tokens: InlineToken[], inverted: boolean): React.ReactNode[] {
  return tokens.map((token, idx) => {
    if (token.type === 'bold') {
      return (
        <strong
          key={idx}
          className={
            inverted ? 'font-semibold text-white' : 'font-semibold text-slate-900 dark:text-white'
          }
        >
          {token.value}
        </strong>
      );
    }

    if (token.type === 'code') {
      return (
        <code
          key={idx}
          className={
            inverted
              ? 'rounded bg-blue-800/80 px-1.5 py-0.5 font-mono text-[0.85em] text-blue-100'
              : 'rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[0.85em] text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700'
          }
        >
          {token.value}
        </code>
      );
    }

    return <React.Fragment key={idx}>{token.value}</React.Fragment>;
  });
}

export function FormattedMessage({
  text,
  className = '',
  inverted = false,
}: FormattedMessageProps) {
  const blocks = parseFormattedBlocks(text);

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className={`space-y-2 leading-relaxed ${className}`.trim()}>
      {blocks.map((block, index) => {
        if (block.type === 'unordered_list') {
          return (
            <ul key={index} className="list-disc space-y-1 pl-5">
              {block.items.map((itemTokens, itemIndex) => (
                <li key={itemIndex}>{renderInlineTokens(itemTokens, inverted)}</li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ordered_list') {
          return (
            <ol key={index} className="list-decimal space-y-1 pl-5">
              {block.items.map((itemTokens, itemIndex) => (
                <li key={itemIndex}>{renderInlineTokens(itemTokens, inverted)}</li>
              ))}
            </ol>
          );
        }

        return (
          <p key={index} className="whitespace-pre-line">
            {renderInlineTokens(block.tokens, inverted)}
          </p>
        );
      })}
    </div>
  );
}
