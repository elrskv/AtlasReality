// The director as asking sees it (F001 1.4, clarification 27): the `AnswerStage` port over the answer reveal,
// the journey's stage and the record of the last answer. Asking tells what came; this tells the director,
// builds the route of the sky that was read for it, and puts the director's phase on the input gate.

import { computed, effect, type ReadonlySignal } from '@preact/signals-core';
import type { AnswerStage, Restoration } from './asking';
import type { AnswerReveal, StarVeil } from '../reveal/answerReveal';
import type { JourneyStage } from '../journey/journeyStage';
import { restore, type AnswerStore } from '../reveal/lastAnswer';
import type { AnsweredQuestion, KnowledgeId, QuestionId, SkySnapshot } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { freshThreads, type RevealEngine } from '../reveal/revealEngine';
import type { RevealGate } from '../reveal/revealGate';
import type { Vec3 } from '../core/vec';
import { veiledStars } from '../reveal/veil';

export interface DirectorParts {
  readonly reveal: AnswerReveal;
  readonly stage: JourneyStage;
  readonly veil: StarVeil;
  readonly store: AnswerStore;
  readonly api: AtlasApi;
  /** The engine's side of the reveal (the same the reveal has): threads held after a reload are told to it. */
  readonly engine?: RevealEngine;
  /** Where the fog waits while a question is out: the current star, else where the camera looks. */
  readonly fogPlace: () => Vec3;
  /** The input gate that learns every phase of the reveal. */
  readonly gate?: RevealGate;
  /** A trial answer found again after a reload is told to the page (`PageApi.adoptDry`). */
  readonly adoptDry?: (answer: AnsweredQuestion) => void;
}

export class RevealDirector implements AnswerStage {
  readonly ready: ReadonlySignal<boolean>;
  readonly revealing: ReadonlySignal<boolean>;

  constructor(private readonly parts: DirectorParts) {
    const { reveal, gate } = parts;
    this.ready = computed(() => reveal.phases.value === 'held');
    this.revealing = computed(() => {
      const phase = reveal.phases.value;
      return phase === 'gather' || phase === 'parting' || phase === 'approach';
    });
    if (gate !== undefined) {
      effect(() => {
        gate.set(reveal.phases.value);
      });
    }
  }

  waiting(): void {
    this.parts.reveal.waiting(this.parts.fogPlace());
  }

  received(answer: AnsweredQuestion): void {
    this.parts.reveal.received(answer);
  }

  laid(sky: SkySnapshot, questionId: QuestionId): Promise<void> {
    const steps = sky.constellations.find((c) => c.questionId === questionId)?.steps ?? [];
    this.parts.stage.offer(questionId, sky);
    return this.parts.reveal.laid({
      steps,
      questionId,
      veiled: () => veiledStars(sky, questionId),
      fresh: freshThreads(sky.constellations, questionId),
    });
  }

  failed(): void {
    this.parts.reveal.failed();
  }

  /**
   * A page that was reloaded: the last answer is read back; one not shown to the end is veiled at once. The page
   * calls `prepare` before the sky is put on the screen so that the veiled stars are never drawn; `restore`,
   * which asking calls, then gives that reading.
   */
  async prepare(sky: SkySnapshot): Promise<void> {
    this.early = this.read(sky);
    await this.early;
  }

  restore(sky: SkySnapshot): Promise<Restoration | null> {
    const early = this.early;
    this.early = null;
    return early ?? this.read(sky);
  }

  private early: Promise<Restoration | null> | null = null;

  /** The stars veiled at the reading; they are let go if the answer is not shown (`forget`). */
  private veiled: readonly KnowledgeId[] = [];

  private async read(sky: SkySnapshot): Promise<Restoration | null> {
    const { store, reveal, veil, api } = this.parts;
    const record = store.load();
    const restored = await restore(sky, record, api);
    if (restored === null) {
      if (record !== null) store.clear();
      return null;
    }
    const { answer } = restored;
    const id = restored.record.questionId;
    if (answer !== null && restored.record.answer !== undefined) this.parts.adoptDry?.(answer);
    // The service may not give the answer now: the reveal is still due (the record says so), `reread` asks again.
    const unfinished = answer === null ? !restored.record.revealed : reveal.resume(answer);
    // A kept answer is on the sky already: its stars stay out of sight from the first frame of the page, and
    // its fresh threads are not out yet either.
    if (unfinished && sky.constellations.some((c) => c.questionId === id)) {
      this.veiled = veiledStars(sky, id);
      veil.veil(this.veiled);
      const fresh = freshThreads(sky.constellations, id);
      if (fresh.length > 0) this.parts.engine?.hold(fresh);
    }
    return { answer, unfinished };
  }

  async reread(): Promise<AnsweredQuestion | null> {
    const { store, reveal, api } = this.parts;
    const record = store.load();
    if (record === null) return null;
    const found = await api.question(record.questionId);
    if (!found.ok) return null;
    reveal.resume(found.value);
    return found.value;
  }

  /** A question is out: the answer that was to be shown again is not, and its stars and threads come out whole. */
  forget(): void {
    for (const id of this.veiled) this.parts.veil.unveil(id);
    this.veiled = [];
    this.parts.engine?.finish();
  }

  /** The author skips the reveal (a tap on the sky, Space, Enter, Escape); whether there was something to skip. */
  skip(): boolean {
    return this.parts.reveal.skip();
  }

  /** The game step: the fog and the reveal move by `seconds`. */
  advance(seconds: number): void {
    this.parts.reveal.advance(seconds);
  }
}
