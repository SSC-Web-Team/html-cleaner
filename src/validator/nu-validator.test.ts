import { describe, expect, it, vi } from 'vitest';
import { validateHtml } from './nu-validator.ts';

function mockFetch(payload: unknown, ok = true) {
  return vi.fn(async () => ({
    ok,
    status: ok ? 200 : 503,
    statusText: ok ? 'OK' : 'Unavailable',
    json: async () => payload,
  })) as unknown as typeof fetch;
}

describe('validateHtml', () => {
  it('wraps fragments and maps line numbers back', async () => {
    const fetchImpl = mockFetch({
      messages: [{ type: 'error', message: 'bad', lastLine: 5, firstColumn: 1, lastColumn: 6 }],
    });
    const result = await validateHtml('<img>', 'en', { fetchImpl });
    const [url, init] = vi.mocked(fetchImpl).mock.calls[0];
    expect(url as string).toContain('out=json');
    expect((init as { body: string }).body).toContain('<!DOCTYPE html>');
    expect(result[0]).toMatchObject({ line: 1, column: 1, endColumn: 6, message: 'bad' });
  });

  it('uses the selected language on the wrapper', async () => {
    const fetchImpl = mockFetch({ messages: [] });
    await validateHtml('<p>Bonjour</p>', 'fr', { fetchImpl });
    expect((vi.mocked(fetchImpl).mock.calls[0][1] as { body: string }).body).toContain(
      '<html lang="fr">',
    );
  });

  it('adds a temporary h1 to heading fragments without a level-one heading', async () => {
    const fetchImpl = mockFetch({
      messages: [{ type: 'error', message: 'bad', lastLine: 6, firstColumn: 1 }],
    });
    const result = await validateHtml('<h2>Section</h2>', 'en', { fetchImpl });
    const body = (vi.mocked(fetchImpl).mock.calls[0][1] as { body: string }).body;

    expect(body).toContain('<body>\n<h1>Temporary heading</h1>\n<h2>Section</h2>');
    expect(result[0]).toMatchObject({ line: 1, column: 1, message: 'bad' });
  });

  it('does not add a temporary h1 when a level-one heading already exists', async () => {
    const fetchImpl = mockFetch({ messages: [] });
    await validateHtml('<h1>Title</h1><h2>Section</h2>', 'en', { fetchImpl });
    expect((vi.mocked(fetchImpl).mock.calls[0][1] as { body: string }).body).not.toContain(
      'Temporary heading',
    );

    const ariaFetchImpl = mockFetch({ messages: [] });
    await validateHtml('<div role="heading" aria-level="1">Title</div><h2>Section</h2>', 'en', {
      fetchImpl: ariaFetchImpl,
    });
    expect((vi.mocked(ariaFetchImpl).mock.calls[0][1] as { body: string }).body).not.toContain(
      'Temporary heading',
    );
  });

  it('does not wrap full documents', async () => {
    const fetchImpl = mockFetch({ messages: [] });
    const doc = '<!DOCTYPE html><html><body></body></html>';
    await validateHtml(doc, 'fr', { fetchImpl });
    expect((vi.mocked(fetchImpl).mock.calls[0][1] as { body: string }).body).toBe(doc);
  });

  it('throws on HTTP errors', async () => {
    await expect(
      validateHtml('<p></p>', 'en', { fetchImpl: mockFetch({}, false) }),
    ).rejects.toThrow(/503/);
  });
});
