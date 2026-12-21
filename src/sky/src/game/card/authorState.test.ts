import { describe, expect, it } from 'vitest';
import { AuthorState, isFree } from './authorState';
import { FakeSight } from '../core/testing';

const FREE = { flying: false, revealing: false, windowOpen: false, inField: false, visible: true };

describe('isFree (clarification 22)', () => {
  it('is free when nothing holds the author', () => {
    expect(isFree(FREE)).toBe(true);
  });

  it.each([
    ['a flight', { flying: true }],
    ['the reveal of an answer', { revealing: true }],
    ['an open window', { windowOpen: true }],
    ['the focus in a field', { inField: true }],
    ['a hidden page', { visible: false }],
  ])('is not free during %s', (_, change) => {
    expect(isFree({ ...FREE, ...change })).toBe(false);
  });
});

function setup() {
  const sight = new FakeSight();
  const state = { window: false, field: false };
  const author = new AuthorState({
    windowOpen: () => state.window,
    field: { inField: () => state.field },
    sight,
  });
  return { author, sight, state };
}

describe('AuthorState', () => {
  it('reads the flight, the reveal, the windows, the field and the page at the moment it is asked', () => {
    const s = setup();
    expect(s.author.free()).toBe(true);
    s.state.window = true;
    expect(s.author.free()).toBe(false);
    s.state.window = false;
    s.state.field = true;
    expect(s.author.free()).toBe(false);
    s.state.field = false;
    s.sight.set(false);
    expect(s.author.free()).toBe(false);
    s.sight.set(true);
    s.author.feed(true, false);
    expect(s.author.free()).toBe(false);
    s.author.feed(false, true);
    expect(s.author.free()).toBe(false);
    s.author.feed(false, false);
    expect(s.author.free()).toBe(true);
  });

  it('reads a flight begun between two frames at once, when it can', () => {
    const sight = new FakeSight();
    let flying = false;
    const author = new AuthorState({
      flying: () => flying,
      windowOpen: () => false,
      field: { inField: () => false },
      sight,
    });
    flying = true;
    expect(author.free()).toBe(false);
    author.feed(true, false);
    flying = false;
    expect(author.free()).toBe(true);
  });

  it('reads a reveal begun after the frame fed it: a held answer that gathers in the same frame', () => {
    let revealing = false;
    const author = new AuthorState({
      revealing: () => revealing,
      windowOpen: () => false,
      field: { inField: () => false },
      sight: new FakeSight(),
    });
    author.feed(false, false);
    revealing = true;
    expect(author.free()).toBe(false);
    revealing = false;
    expect(author.free()).toBe(true);
  });

  it('after the video card is lost, a flight frozen mid-way does not hold the author', () => {
    const author = new AuthorState({
      flying: () => true,
      windowOpen: () => false,
      field: { inField: () => false },
      sight: new FakeSight(),
    });
    expect(author.free()).toBe(false);
    author.lose();
    expect(author.free()).toBe(true);
    expect(author.blocked.value).toBe(false);
    // Frames come back: the flight is read live again.
    author.feed(true, false);
    expect(author.free()).toBe(false);
  });

  it('is blocked during a flight or a reveal only: the line of messages does not act then', () => {
    const s = setup();
    expect(s.author.blocked.value).toBe(false);
    s.author.feed(true, false);
    expect(s.author.blocked.value).toBe(true);
    s.author.feed(false, true);
    expect(s.author.blocked.value).toBe(true);
    s.author.feed(false, false);
    s.state.window = true;
    expect(s.author.blocked.value).toBe(false);
  });

  it('does not wake its readers when a frame feeds the same state again', () => {
    const s = setup();
    let changes = 0;
    const stop = s.author.blocked.subscribe(() => {
      changes += 1;
    });
    s.author.feed(true, false);
    s.author.feed(true, false);
    s.author.feed(true, true);
    s.author.feed(false, false);
    stop();
    expect(changes).toBe(3);
  });
});
