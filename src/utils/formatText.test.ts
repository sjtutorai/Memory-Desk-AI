import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFormattedBlocks, parseInlineTokens } from './formatText.ts';

test('parseInlineTokens extracts bold, inline code, and plain text safely', () => {
  const tokens = parseInlineTokens(
    'Reset **Primary Router** via `ping 192.168.1.1` before escalating.'
  );
  assert.deepEqual(tokens, [
    { type: 'text', value: 'Reset ' },
    { type: 'bold', value: 'Primary Router' },
    { type: 'text', value: ' via ' },
    { type: 'code', value: 'ping 192.168.1.1' },
    { type: 'text', value: ' before escalating.' },
  ]);
});

test('parseFormattedBlocks handles paragraphs, bullet lists, and numbered lists', () => {
  const input = [
    'Summary for **Alex Rivera**:',
    '',
    '- Confirmed **evening drops** around 8 PM',
    '* Tested `ISP-DNS-Fallback`',
    '',
    '1. Dispatch replacement **modem**',
    '2. Follow up after 48 hours',
  ].join('\n');

  const blocks = parseFormattedBlocks(input);
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].type, 'paragraph');
  assert.equal(blocks[1].type, 'unordered_list');
  assert.equal(blocks[1].items.length, 2);
  assert.equal(blocks[2].type, 'ordered_list');
  assert.equal(blocks[2].items.length, 2);
});

test('parseFormattedBlocks preserves raw HTML characters as literal plain text', () => {
  const blocks = parseFormattedBlocks('<script>alert(1)</script> **safe**');
  assert.equal(blocks.length, 1);
  assert.deepEqual(blocks[0], {
    type: 'paragraph',
    tokens: [
      { type: 'text', value: '<script>alert(1)</script> ' },
      { type: 'bold', value: 'safe' },
    ],
  });
});

test('parseFormattedBlocks returns empty array for blank input', () => {
  assert.deepEqual(parseFormattedBlocks('   \n  '), []);
  assert.deepEqual(parseFormattedBlocks(''), []);
});
