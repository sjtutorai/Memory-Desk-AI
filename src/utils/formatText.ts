export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'code'; value: string };

export type FormattedBlock =
  | { type: 'paragraph'; tokens: InlineToken[] }
  | { type: 'unordered_list'; items: InlineToken[][] }
  | { type: 'ordered_list'; items: InlineToken[][] };

const INLINE_PATTERN = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`)/g;

export function parseInlineTokens(text: string): InlineToken[] {
  if (!text) return [];
  const tokens: InlineToken[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, index) });
    }

    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
      tokens.push({ type: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`') && raw.length > 2) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    } else {
      tokens.push({ type: 'text', value: raw });
    }

    lastIndex = index + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

const UNORDERED_ITEM_RE = /^\s*[-*•]\s+(.+)$/;
const ORDERED_ITEM_RE = /^\s*\d+[.)]\s+(.+)$/;

export function parseFormattedBlocks(input: string): FormattedBlock[] {
  if (!input || !input.trim()) return [];

  const normalized = input.replace(/\r\n/g, '\n').trim();
  const lines = normalized.split('\n');
  const blocks: FormattedBlock[] = [];

  let paragraphLines: string[] = [];
  let listType: 'unordered_list' | 'ordered_list' | null = null;
  let listItems: InlineToken[][] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const joined = paragraphLines.join('\n').trim();
    if (joined) {
      blocks.push({
        type: 'paragraph',
        tokens: parseInlineTokens(joined),
      });
    }
    paragraphLines = [];
  };

  const flushList = () => {
    if (!listType || listItems.length === 0) {
      listType = null;
      listItems = [];
      return;
    }
    blocks.push({
      type: listType,
      items: listItems,
    });
    listType = null;
    listItems = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }

    const unorderedMatch = line.match(UNORDERED_ITEM_RE);
    if (unorderedMatch) {
      flushParagraph();
      if (listType && listType !== 'unordered_list') {
        flushList();
      }
      listType = 'unordered_list';
      listItems.push(parseInlineTokens(unorderedMatch[1].trim()));
      continue;
    }

    const orderedMatch = line.match(ORDERED_ITEM_RE);
    if (orderedMatch) {
      flushParagraph();
      if (listType && listType !== 'ordered_list') {
        flushList();
      }
      listType = 'ordered_list';
      listItems.push(parseInlineTokens(orderedMatch[1].trim()));
      continue;
    }

    flushList();
    paragraphLines.push(line);
  }

  flushParagraph();
  flushList();

  return blocks;
}
