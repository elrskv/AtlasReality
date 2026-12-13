// Stars the service does not know (BUG-017, criterion 11). An answer the service did not keep (a dry run)
// may name a knowledge it made for the answer; that knowledge was rolled back with it, and the service
// answers 404 for it — also to a flight there, which the sky would take for a refusal and undo. Such a
// star is flown to on the page only: the game's port is wrapped, and the wrapper answers the flight
// itself, and «Назад» from that star too. The game itself does not tell such stars apart.
//
// From the first flight to such a star the wrapper keeps the trail the author sees as a stack of steps,
// over the trail as it was then (`base`). Each step says whether it put a step on the service's trail: a
// flight to such a star does not, nor a flight to the star the service stands at already (B001 adds
// nothing then; an old number of a merged knowledge counts as the knowledge it was merged into). «Назад»
// takes the top step off, and asks the service to go back only for a step it holds, so its trail stays in
// step with what the author sees. A write that may have been done — its answer lost, or the service
// failed after it (not a refusal) — is settled by reading the service's trail before the next write, as
// clarification 10 asks: a flight it did not write leaves the trail. With the stack empty again,
// everything goes to the service as it is.
//
// A star is known to be one when an answer of this page named it and the service then said 404 for it
// (the sky asks for every star of an unkept answer it lacks, `unsavedRoutes.ts`).

import type { AnsweredQuestion, Arrival, KnowledgeId, KnowledgeView, Trail } from './model';
import { NOTHING_BEHIND } from './moves';
import type { AtlasApi } from './ports';
import { isRefusal, ok, type Failure, type Result } from './result';

const NOT_FOUND = 404;
const NOTHING_BEHIND_CODE = 'nothing-behind';

/** What is shown at such a star: its name from the answer, and nothing the service would tell. */
export const pageView = (id: KnowledgeId, name: string): KnowledgeView => ({
  star: { id, name, kind: null, largeArea: null, generality: 0 },
  origin: 'ai',
  largeAreas: [],
  areaNodes: [],
  articleStart: null,
  ways: [],
  fogCount: 0,
  card: null,
  // Spec F002: no card is being written for a star the service does not know; 8 s is the service's default.
  cardWriting: false,
  cardWritingP50Seconds: 8,
  trial: null,
});

/** A step the author saw: to `at` (`name`: a star the service does not know); `held`: the service has it. */
interface Step {
  readonly at: KnowledgeId;
  readonly name: string | null;
  readonly held: boolean;
}

/**
 * What is not sure until the service's trail is read: whether a flight to `step` (made with the service at
 * `before`) or a «Назад» from `step` was done; or `base`, the trail under the steps.
 */
type Unsure =
  | { readonly kind: 'flight'; readonly step: Step; readonly before: KnowledgeId | null }
  | { readonly kind: 'back'; readonly step: Step }
  | { readonly kind: 'base' };

const failed = (error: Failure): Result<never> => ({ ok: false, error });
/** A write that failed and may still have been done: no answer, or a failure that is not a refusal. */
const maybeDone = (result: Result<unknown>): boolean => !result.ok && !isRefusal(result.error);

/** What the wrapper knows: the knowledge answers named, which of them the service lacks, the steps seen. */
class PageStars {
  /** The names of the knowledge the answers of this page named. */
  private readonly named = new Map<KnowledgeId, string>();
  /** Of those, the ones the service does not know. */
  private readonly pageOnly = new Map<KnowledgeId, string>();
  /** Where the author is while there are no steps, as the service last said. */
  private here: Trail = { standingAt: null, cameFrom: null };
  /** A write made with no steps may have been done: where the author is is not sure. */
  private doubt = false;
  private base: Trail = this.here;
  private steps: Step[] = [];
  /** Where the service has the author. */
  private serviceAt: KnowledgeId | null = null;
  private unsure: Unsure | null = null;

  constructor(private readonly api: AtlasApi) {}

  readonly heard = (result: Result<AnsweredQuestion>): Result<AnsweredQuestion> => {
    if (result.ok) for (const step of result.value.route) this.named.set(step.knowledge, step.name);
    return result;
  };

  readonly knowledge = async (id: KnowledgeId): Promise<Result<KnowledgeView>> => {
    const result = await this.api.knowledge(id);
    const name = this.named.get(id);
    if (!result.ok && result.error.status === NOT_FOUND && name !== undefined) this.pageOnly.set(id, name);
    return result;
  };

  readonly trail = async (): Promise<Result<Trail>> => {
    const result = await this.api.trail();
    if (!result.ok) return result;
    if (this.steps.length === 0) {
      this.here = result.value;
      this.doubt = false;
      return result;
    }
    this.resolve(result.value);
    return ok(this.seen());
  };

  readonly fly = async (to: KnowledgeId): Promise<Result<Arrival>> => {
    const name = this.pageOnly.get(to) ?? null;
    if (this.steps.length === 0) {
      if (name === null) return this.passed(await this.api.fly(to), to);
      await this.startSteps();
    }
    // A flight on the page writes nothing: what is not sure waits for the next write.
    if (name !== null) {
      this.steps.push({ at: to, name, held: false });
      return this.shown(pageView(to, name));
    }
    const unsettled = await this.settle();
    if (unsettled !== null) return unsettled;
    const before = this.serviceAt;
    const result = await this.api.fly(to);
    if (result.ok) {
      // The star the service wrote: an old number comes back as the knowledge it was merged into.
      const at = result.value.trail.standingAt ?? to;
      this.steps.push({ at, name: null, held: before !== at });
      this.serviceAt = at;
      return this.shown(result.value.knowledge, result.value.firstVisit);
    }
    // A flight that may have been written stays on the screen (the game says it was not written).
    if (maybeDone(result)) {
      const step: Step = { at: to, name: null, held: before !== to };
      this.steps.push(step);
      this.unsure = { kind: 'flight', step, before };
    }
    return result;
  };

  readonly back = async (): Promise<Result<Arrival>> => {
    if (this.steps.length === 0) return this.passed(await this.api.back(), null);
    const unsettled = await this.settle();
    if (unsettled !== null) return unsettled;
    const top = this.steps.at(-1);
    if (top === undefined) return this.passed(await this.api.back(), null);
    if (this.steps.length === 1 && this.base.standingAt === null) return NOTHING_BEHIND;
    return top.held ? this.backHeld(top) : this.backOnPage();
  };

  /** «Назад» from a step the service holds: it goes back too. Its first star it cannot leave (409). */
  private async backHeld(top: Step): Promise<Result<Arrival>> {
    const result = await this.api.back();
    if (!result.ok) {
      if (result.error.code === NOTHING_BEHIND_CODE) return this.backOnPage();
      if (maybeDone(result)) this.unsure = { kind: 'back', step: top };
      return result;
    }
    this.serviceAt = result.value.trail.standingAt;
    const below = this.steps.at(-2);
    const name = below?.name ?? null;
    this.steps.pop();
    return this.shown(
      below !== undefined && name !== null ? pageView(below.at, name) : result.value.knowledge,
    );
  }

  /** «Назад» the service takes no part in: to the step below, once its star can be shown. */
  private async backOnPage(): Promise<Result<Arrival>> {
    const below = this.steps.at(-2);
    const to = below?.at ?? this.base.standingAt;
    if (to === null) return NOTHING_BEHIND;
    const name = below?.name ?? null;
    const view = name === null ? await this.api.knowledge(to) : ok(pageView(to, name));
    if (!view.ok) return view;
    this.steps.pop();
    return this.shown(view.value);
  }

  /** The service's answer while there are no steps: it tells where the author is. */
  private passed(result: Result<Arrival>, to: KnowledgeId | null): Result<Arrival> {
    if (result.ok) {
      this.here = result.value.trail;
      this.doubt = false;
    } else if (maybeDone(result)) {
      this.doubt = true;
      // The game keeps a flight that may have been written on the screen.
      if (to !== null) this.here = { standingAt: to, cameFrom: this.here.standingAt };
    }
    return result;
  }

  /** The first step the service does not see: the trail as it is now lies under the steps. */
  private async startSteps(): Promise<void> {
    this.base = this.here;
    this.serviceAt = this.here.standingAt;
    if (!this.doubt) return;
    this.doubt = false;
    this.unsure = { kind: 'base' };
    const read = await this.api.trail();
    if (read.ok) this.resolve(read.value);
  }

  /** Before a write: what is not sure is settled by the service's trail; its failure if it cannot be read. */
  private async settle(): Promise<Result<never> | null> {
    if (this.unsure === null) return null;
    const read = await this.api.trail();
    if (!read.ok) return failed(read.error);
    this.resolve(read.value);
    return null;
  }

  private resolve(service: Trail): void {
    const unsure = this.unsure;
    this.unsure = null;
    this.serviceAt = service.standingAt;
    if (unsure === null) return;
    if (unsure.kind === 'base') {
      this.base = service;
      return;
    }
    const step = unsure.step;
    // A flight was written if it moved the service (to the star asked, or the one it was merged into); a
    // «Назад» was done if the service has left the step's star (a held step's star differs from the one
    // before it).
    const written = unsure.kind === 'flight' && service.standingAt !== unsure.before;
    const kept: Step | null =
      unsure.kind === 'back'
        ? { ...step, held: step.held && service.standingAt === step.at }
        : written
          ? { ...step, at: service.standingAt ?? step.at, held: true }
          : step.held
            ? null
            : step;
    this.steps = this.steps.flatMap((s) => (s !== step ? [s] : kept === null ? [] : [kept]));
    if (this.steps.length === 0) this.here = this.base;
  }

  /** The trail the author sees: the top two steps, or what lay under them. */
  private seen(): Trail {
    const n = this.steps.length;
    const top = this.steps.at(-1);
    if (top === undefined) return this.base;
    return { standingAt: top.at, cameFrom: n >= 2 ? (this.steps[n - 2]?.at ?? null) : this.base.standingAt };
  }

  private shown(knowledge: KnowledgeView, firstVisit = false): Result<Arrival> {
    if (this.steps.length === 0) this.here = this.base;
    return ok({ trail: this.seen(), knowledge, firstVisit });
  }
}

/** `api`, with flights to and «Назад» from the stars the service does not know made on the page. */
export function withPageStars(api: AtlasApi): AtlasApi {
  const page = new PageStars(api);
  return {
    ...api,
    ask: (question, submission) => api.ask(question, submission).then(page.heard),
    askNext: (id, n, submission) => api.askNext(id, n, submission).then(page.heard),
    bySubmission: (submission, timeoutMs) => api.bySubmission(submission, timeoutMs).then(page.heard),
    knowledge: page.knowledge,
    trail: page.trail,
    fly: page.fly,
    back: page.back,
  };
}
