import { useMemo } from 'react';
import type { ProjectFile } from '../types';

interface CodeViewerProps {
  code: string;
  language: ProjectFile['language'];
  compact?: boolean;
}

interface Token {
  text: string;
  className: string;
}

const PY_KEYWORDS = new Set([
  'async', 'await', 'def', 'class', 'return', 'import', 'from', 'as', 'if', 'elif', 'else',
  'for', 'in', 'try', 'except', 'raise', 'with', 'True', 'False', 'None', 'and', 'or', 'not',
  'pass', 'continue', 'break', 'lambda', 'yield',
]);

const TS_KEYWORDS = new Set([
  'import', 'export', 'from', 'const', 'let', 'var', 'function', 'async', 'await', 'return',
  'if', 'else', 'for', 'of', 'in', 'new', 'throw', 'try', 'catch', 'typeof', 'interface',
  'type', 'as', 'true', 'false', 'null', 'undefined', 'void', 'continue', 'break', 'default',
]);

function tokenizeLine(line: string, language: ProjectFile['language']): Token[] {
  if (language === 'markdown') {
    if (/^#{1,6}\s/.test(line)) {
      return [{ text: line, className: 'text-[#25F4EE] font-semibold' }];
    }
    if (/^\s*[-*]\s/.test(line)) {
      return [{ text: line, className: 'text-slate-200' }];
    }
    if (/^```/.test(line.trim())) {
      return [{ text: line, className: 'text-slate-500' }];
    }
    return [{ text: line, className: 'text-slate-300' }];
  }

  if (language === 'env' || language === 'text') {
    if (line.trim().startsWith('#')) {
      return [{ text: line, className: 'text-slate-500 italic' }];
    }
    const eqIndex = line.indexOf('=');
    if (language === 'env' && eqIndex > 0) {
      return [
        { text: line.slice(0, eqIndex), className: 'text-[#25F4EE]' },
        { text: '=', className: 'text-slate-500' },
        { text: line.slice(eqIndex + 1), className: 'text-emerald-300' },
      ];
    }
    return [{ text: line, className: 'text-slate-300' }];
  }

  if (language === 'json') {
    const tokens: Token[] = [];
    const regex = /("(?:\\.|[^"\\])*")\s*:|("(?:\\.|[^"\\])*")|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        tokens.push({ text: line.slice(lastIndex, match.index), className: 'text-slate-400' });
      }
      if (match[1]) {
        tokens.push({ text: match[1], className: 'text-[#25F4EE]' });
        tokens.push({ text: line.slice(match.index + match[1].length, match.index + match[0].length), className: 'text-slate-400' });
      } else if (match[2]) {
        tokens.push({ text: match[2], className: 'text-emerald-300' });
      } else if (match[3]) {
        tokens.push({ text: match[3], className: 'text-[#FE2C55]' });
      } else if (match[4]) {
        tokens.push({ text: match[4], className: 'text-amber-300' });
      }
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < line.length) {
      tokens.push({ text: line.slice(lastIndex), className: 'text-slate-400' });
    }
    return tokens;
  }

  // Python or TypeScript tokenizer
  const isPython = language === 'python';
  const keywords = isPython ? PY_KEYWORDS : TS_KEYWORDS;
  const commentPattern = isPython ? '#.*$' : '\\/\\/.*$';
  const tokenRegex = new RegExp(
    `(${commentPattern})|("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`(?:\\\\.|[^\`\\\\])*\`)|(@[a-zA-Z_][\\w.]*)|\\b([a-zA-Z_][\\w]*)\\b|(\\b\\d+(?:\\.\\d+)?\\b)`,
    'g'
  );

  const tokens: Token[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ text: line.slice(lastIndex, match.index), className: 'text-slate-300' });
    }
    if (match[1]) {
      tokens.push({ text: match[1], className: 'text-slate-500 italic' });
    } else if (match[2]) {
      tokens.push({ text: match[2], className: 'text-emerald-300' });
    } else if (match[3]) {
      tokens.push({ text: match[3], className: 'text-amber-300' });
    } else if (match[4]) {
      const word = match[4];
      if (keywords.has(word)) {
        tokens.push({ text: word, className: 'text-[#FE2C55]' });
      } else if (line[match.index + word.length] === '(') {
        tokens.push({ text: word, className: 'text-[#25F4EE]' });
      } else if (/^[A-Z][a-zA-Z0-9]*$/.test(word)) {
        tokens.push({ text: word, className: 'text-sky-300' });
      } else {
        tokens.push({ text: word, className: 'text-slate-200' });
      }
    } else if (match[5]) {
      tokens.push({ text: match[5], className: 'text-amber-300' });
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < line.length) {
    tokens.push({ text: line.slice(lastIndex), className: 'text-slate-300' });
  }
  return tokens;
}

export function CodeViewer({ code, language, compact = false }: CodeViewerProps) {
  const lines = useMemo(() => {
    const rawLines = code.replace(/\r\n/g, '\n').split('\n');
    return rawLines.map((line) => tokenizeLine(line, language));
  }, [code, language]);

  return (
    <div
      className={`overflow-auto bg-[#0B101B] font-mono tabular-nums ${
        compact ? 'text-[11.5px] leading-5 max-h-72 rounded-md border border-slate-800/80' : 'text-[12px] leading-[1.6] h-full'
      }`}
    >
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((tokens, index) => (
            <tr key={index} className="hover:bg-slate-800/25">
              {!compact && (
                <td className="select-none w-11 pr-3 pl-3 py-0 text-right align-top text-slate-600 border-r border-slate-800/60">
                  {index + 1}
                </td>
              )}
              <td className={`whitespace-pre align-top ${compact ? 'px-3 py-0' : 'pl-4 pr-4 py-0'}`}>
                {tokens.length === 0 ? (
                  '\u00A0'
                ) : (
                  tokens.map((token, tokenIdx) => (
                    <span key={tokenIdx} className={token.className}>
                      {token.text}
                    </span>
                  ))
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
