import { expect, test } from 'vitest';
import { JSDOM } from 'jsdom';

import { cleanAttributes } from './attributes.ts';

test('preserve class attribute', () => {
  const html = '<div class="well well-lg">Test</div>';
  const dom = new JSDOM(html);
  const { document } = dom.window;

  cleanAttributes(document);

  expect(document.body.innerHTML).toBe(html);
});

test('keep id attribute', () => {
  const html = '<div id="some-id">Test</div>';
  const dom = new JSDOM(html);
  const { document } = dom.window;

  cleanAttributes(document);

  expect(document.body.innerHTML).toBe(html);
});

test('remove type attribute from list items only', () => {
  const dom = new JSDOM('<li type="a">Item</li><input type="text">');
  const { document } = dom.window;

  cleanAttributes(document);

  expect(document.body.innerHTML).toBe('<li>Item</li><input type="text">');
});
