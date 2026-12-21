import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-800/90 text-[#25F4EE] font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownText({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let listBuffer: string[] = [];
  let orderedBuffer: string[] = [];
  let codeBuffer: string[] | null = null;
  let keyCounter = 0;

  const flushLists = () => {
    if (listBuffer.length > 0) {
      blocks.push(
        <ul key={`ul_${keyCounter++}`} className="list-disc pl-5 space-y-1.5 text-slate-300 my-2">
          {listBuffer.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      listBuffer = [];
    }
    if (orderedBuffer.length > 0) {
      blocks.push(
        <ol key={`ol_${keyCounter++}`} className="list-decimal pl-5 space-y-1.5 text-slate-300 my-2">
          {orderedBuffer.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      orderedBuffer = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    if (line.trim().startsWith('```')) {
      flushLists();
      if (codeBuffer === null) {
        codeBuffer = [];
      } else {
        blocks.push(
          <pre
            key={`code_${keyCounter++}`}
            className="my-2.5 p-3 rounded-lg bg-[#0B101B] border border-slate-800/80 overflow-x-auto font-mono text-[12px] leading-relaxed text-slate-200"
          >
            {codeBuffer.join('\n')}
          </pre>
        );
        codeBuffer = null;
      }
      continue;
    }

    if (codeBuffer !== null) {
      codeBuffer.push(rawLine);
      continue;
    }

    if (!line.trim()) {
      flushLists();
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      flushLists();
      blocks.push(
        <h4
          key={`h_${keyCounter++}`}
          className="text-[13.5px] font-semibold text-white mt-3 mb-1 tracking-tight"
        >
          {renderInline(headingMatch[2])}
        </h4>
      );
      continue;
    }

    const ulMatch = line.match(/^\s*[-*]\s+(.*)$/);
    if (ulMatch) {
      if (orderedBuffer.length > 0) flushLists();
      listBuffer.push(ulMatch[1]);
      continue;
    }

    const olMatch = line.match(/^\s*\d+\.\s+(.*)$/);
    if (olMatch) {
      if (listBuffer.length > 0) flushLists();
      orderedBuffer.push(olMatch[1]);
      continue;
    }

    flushLists();
    blocks.push(
      <p key={`p_${keyCounter++}`} className="text-[13.5px] leading-relaxed text-slate-200 my-1.5">
        {renderInline(line)}
      </p>
    );
  }

  flushLists();
  if (codeBuffer !== null && codeBuffer.length > 0) {
    blocks.push(
      <pre
        key={`code_end_${keyCounter++}`}
        className="my-2.5 p-3 rounded-lg bg-[#0B101B] border border-slate-800/80 overflow-x-auto font-mono text-[12px] leading-relaxed text-slate-200"
      >
        {codeBuffer.join('\n')}
      </pre>
    );
  }

  return <div className="space-y-1">{blocks}</div>;
}
