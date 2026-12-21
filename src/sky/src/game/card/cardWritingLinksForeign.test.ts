// A proposal of links that another device makes (spec F002 1.2, clarification 24, test 14e): the sign
// `linksWriting` without a writing here is a wait with no button; its end without ways is silent.

import { describe, expect, it } from 'vitest';
import { ok } from '../core/result';
import { linksView, rig, script, view } from './cardWritingTesting';

describe('a links writing as the window and the loader see it', () => {
  it('the window reads it as links, the loader gets no median (no ring, no burst)', () => {
    const r = rig({ proposeLinks: () => new Promise(() => undefined) });
    void r.writing.links(1);
    expect(r.writing.writingInput(1)).toEqual({ phase: 'writing', kind: 'links', error: null });
    expect(r.events.some((e) => e.startsWith('begin 1 ') && e.endsWith(' null'))).toBe(true);
  });
});

describe('14e: links of another device', () => {
  it('the sign without a writing here: a wait with no note; ways at its end are told as not own', async () => {
    const r = rig({ knowledge: script(ok(linksView({ writing: true })), ok(linksView({ ways: true }))) });
    r.writing.noticed(linksView({ writing: true }));
    expect(r.writing.entries.value.get(1)).toMatchObject({ kind: 'links', phase: 'writing' });
    expect(r.notes.held.size).toBe(0);
    await r.clock.advance(4_000);
    expect(r.ends).toMatchObject([{ kind: 'links', result: 'ready', own: false }]);
  });

  it('its end without ways is silent', async () => {
    const r = rig({ knowledge: script(ok(linksView({ writing: true })), ok(linksView())) });
    r.writing.noticed(linksView({ writing: true }));
    await r.clock.advance(4_000);
    expect(r.ends).toEqual([]);
    expect(r.writing.entries.value.size).toBe(0);
  });

  it('a card writing is still a card foreign writing; the signs are not mixed', () => {
    const r = rig({ knowledge: script(ok(linksView({ writing: true }))) });
    r.writing.noticed(view(1, 'none', true));
    expect(r.writing.entries.value.get(1)?.kind).toBe('card');
  });

  it('the sign of links does not mark a pressed card as seen', () => {
    const r = rig({
      writeCard: () => new Promise<never>(() => undefined),
      knowledge: script(ok(linksView())),
    });
    void r.writing.write(1);
    r.writing.noticed(linksView({ writing: true }));
    expect(r.writing.entries.value.get(1)?.seenWriting).toBe(false);
  });
});
