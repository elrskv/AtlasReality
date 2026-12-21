// The one holder of the latest accepted knowledge of every star (spec F002, plan decisions 1 and 2).
// It wraps the service port: a flight, an arrival, a read, a written card and a poll answer in any order
// leave the newest knowledge, not the last to arrive.

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { SavedBase } from './cardText';
import type { Arrival, KnowledgeId, KnowledgeView, WrittenKnowledge } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { ok, type Result } from '../core/result';

interface Entry {
  readonly view: KnowledgeView;
  /** The generation of the answer this view came from. */
  readonly generation: number;
  /** A trial answer: shown until the page reloads, whatever is read later. */
  readonly pinned: boolean;
  /** Only with a trial «more» over a saved card. */
  readonly base: SavedBase | null;
}

type Kind = 'read' | 'card' | 'more' | 'links';

export class KnowledgeBook implements AtlasApi {
  private readonly entries = new Map<KnowledgeId, Entry>();
  /** Requested number → canonical number, for knowledge the service merged into another. */
  private readonly merges = new Map<KnowledgeId, KnowledgeId>();
  private readonly snapshots = signal<ReadonlyMap<KnowledgeId, KnowledgeView>>(new Map());
  private counter = 0;

  /** The accepted knowledge by canonical number. */
  readonly views: ReadonlySignal<ReadonlyMap<KnowledgeId, KnowledgeView>> = this.snapshots;

  constructor(private readonly api: AtlasApi) {}

  /** The accepted knowledge of `id` (a merged number is resolved); reactive inside a computed or an effect. */
  view(id: KnowledgeId): KnowledgeView | undefined {
    return this.snapshots.value.get(this.canonicalId(id));
  }

  /** The same without subscribing. */
  peekView(id: KnowledgeId): KnowledgeView | undefined {
    return this.snapshots.peek().get(this.canonicalId(id));
  }

  /** The number the knowledge is kept under: `id` itself unless the service merged it into another. */
  canonicalId(id: KnowledgeId): KnowledgeId {
    return this.merges.get(id) ?? id;
  }

  /** The generation of the accepted knowledge of `id`; 0 when there is none. */
  generationOf(id: KnowledgeId): number {
    return this.entries.get(this.canonicalId(id))?.generation ?? 0;
  }

  /** What a trial «more» keeps of the saved card under it; `null` when the view is not a trial «more». */
  savedBaseOf(id: KnowledgeId): SavedBase | null {
    return this.entries.get(this.canonicalId(id))?.base ?? null;
  }

  sky: AtlasApi['sky'] = () => this.api.sky();
  ask: AtlasApi['ask'] = (question, submission) => this.api.ask(question, submission);
  askNext: AtlasApi['askNext'] = (id, n, submission) => this.api.askNext(id, n, submission);
  bySubmission: AtlasApi['bySubmission'] = (submission, timeoutMs) =>
    this.api.bySubmission(submission, timeoutMs);
  question: AtlasApi['question'] = (id) => this.api.question(id);
  trail: AtlasApi['trail'] = () => this.api.trail();

  async knowledge(id: KnowledgeId): Promise<Result<KnowledgeView>> {
    const generation = this.next();
    const result = await this.api.knowledge(id);
    if (!result.ok) return result;
    return ok(this.accept(id, result.value, generation, 'read', false));
  }

  async fly(to: KnowledgeId): Promise<Result<Arrival>> {
    return this.arrival(to, this.next(), await this.api.fly(to));
  }

  async back(): Promise<Result<Arrival>> {
    // The generation is taken before the call; the star is known only from the answer.
    const generation = this.next();
    const result = await this.api.back();
    return this.arrival(null, generation, result);
  }

  async writeCard(id: KnowledgeId): Promise<Result<WrittenKnowledge>> {
    return this.written(id, 'card', await this.api.writeCard(id));
  }

  async writeMore(id: KnowledgeId): Promise<Result<WrittenKnowledge>> {
    return this.written(id, 'more', await this.api.writeMore(id));
  }

  async proposeLinks(id: KnowledgeId): Promise<Result<WrittenKnowledge>> {
    return this.written(id, 'links', await this.api.proposeLinks(id));
  }

  private next(): number {
    this.counter += 1;
    return this.counter;
  }

  private arrival(to: KnowledgeId | null, generation: number, result: Result<Arrival>): Result<Arrival> {
    if (!result.ok) return result;
    const arrival = result.value;
    const view = this.accept(to ?? arrival.knowledge.star.id, arrival.knowledge, generation, 'read', false);
    return ok(view === arrival.knowledge ? arrival : { ...arrival, knowledge: view });
  }

  private written(
    id: KnowledgeId,
    kind: 'card' | 'more' | 'links',
    result: Result<WrittenKnowledge>,
  ): Result<WrittenKnowledge> {
    if (!result.ok) return result;
    // A write answer takes its generation when it arrives, so it is newer than every read started before.
    const { view, dry, untargeted } = result.value;
    return ok({ view: this.accept(id, view, this.next(), kind, dry), dry, untargeted });
  }

  /** Stores the answer if it is the newest for its knowledge; returns the view that stands in the book. */
  private accept(
    requested: KnowledgeId,
    answer: KnowledgeView,
    generation: number,
    kind: Kind,
    dry: boolean,
  ): KnowledgeView {
    // The answer's own number may itself have been merged since (a late answer): resolve it first, and tie the
    // requested number to the result even when the answer then yields, so a window opened by it finds a view.
    const canonical = this.canonicalId(answer.star.id);
    if (requested !== canonical) this.merge(requested, canonical);
    if (answer.star.id !== canonical) this.merge(answer.star.id, canonical);
    const before = this.entries.get(canonical);
    // A write answer is the newest by construction; a read yields to a newer answer and to a trial pin.
    if (kind === 'read' && before !== undefined && (before.pinned || before.generation > generation)) {
      return before.view;
    }
    // A trial answer of links with no way to a knowledge of the sky shows nothing: the book keeps what it has.
    if (dry && kind === 'links' && answer.ways.length === 0) return answer;
    const entry: Entry =
      dry && kind !== 'read'
        ? {
            view: this.trialView(answer, kind, before),
            generation,
            pinned: true,
            base: this.baseOf(kind, before, answer),
          }
        : { view: answer, generation, pinned: false, base: null };
    this.entries.set(canonical, entry);
    this.snapshots.value = new Map(this.snapshots.peek()).set(canonical, entry.view);
    return entry.view;
  }

  /** `from` is now kept under `to`: one snapshot, one generation (the entry of `from` moves if `to` has none). */
  private merge(from: KnowledgeId, to: KnowledgeId): void {
    this.merges.set(from, to);
    for (const [key, target] of this.merges) if (target === from) this.merges.set(key, to);
    const moved = this.entries.get(from);
    if (moved === undefined) return;
    this.entries.delete(from);
    const rest = new Map(this.snapshots.peek());
    rest.delete(from);
    if (!this.entries.has(to)) {
      this.entries.set(to, moved);
      rest.set(to, moved.view);
    }
    this.snapshots.value = rest;
  }

  /** A trial answer as the book shows it: marked, and with the ways kept when the answer has none with a target. */
  private trialView(
    answer: KnowledgeView,
    trial: 'card' | 'more' | 'links',
    before: Entry | undefined,
  ): KnowledgeView {
    // Links: the answer's ways are the point, and it comes here only with one (a target).
    if (trial === 'links') return { ...answer, trial };
    // Ways: the answer's, unless none of its links has a target (clarification 17), then the previous ones.
    const targeted = answer.card?.links.some((link) => link.to !== null) ?? false;
    const ways = targeted || before === undefined ? answer.ways : before.view.ways;
    return { ...answer, trial, ways };
  }

  /**
   * The saved part under a trial «more». A «more» adds one paragraph, so the saved text is the answer's text
   * before its last blank line. The marks are those of the saved card the book holds only when its text is that
   * very text (the check may have corrected it since the last read); otherwise the answer's own.
   */
  private baseOf(kind: Kind, before: Entry | undefined, answer: KnowledgeView): SavedBase | null {
    if (kind !== 'more') return null;
    if (before !== undefined && before.base !== null) return before.base;
    const card = answer.card;
    if (card === null) return null;
    const cut = card.description.lastIndexOf('\n\n');
    if (cut < 0) return null;
    const saved = before?.view.trial === null ? before.view.card : null;
    const marks = saved?.description === card.description.slice(0, cut) ? saved : card;
    return {
      verification: marks.verification,
      check: marks.check,
      corrections: marks.corrections,
      savedLength: cut,
    };
  }
}
