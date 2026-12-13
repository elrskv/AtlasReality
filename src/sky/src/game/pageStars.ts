// Stars the service does not know (BUG-017, criterion 11). An answer the service did not keep (a dry run)
// may name a knowledge it made for the answer; that knowledge was rolled back with it, and the service
// answers 404 for it — also to a flight there, which the sky would take for a refusal and undo. Such a
// star is flown to on the page only: the game's port is wrapped, and the wrapper answers the flight
// itself, and «Назад» from that star too. The game itself does not tell such stars apart.
//
// From the first flight to such a star the wrapper keeps the trail the author sees as a stack of steps,
// over the trail as it was then (`base`). Each step says whether it put a step on the service's trail: a
// flight to such a star does not, nor a flight to the star the service stands at already (B001 adds
// nothing then). «Назад» takes the top step off, and asks the service to go back only for a step it holds,
// so its trail stays in step with what the author sees. A write whose answer was lost may or may not have
// been done: the service's trail is read before the next one, as clarification 10 asks. With the stack
// empty again, everything goes to the service as it is.
//
// A star is known to be one when an answer of this page named it and the service then said 404 for it
// (the sky asks for every star of an unkept answer it lacks, `unsavedRoutes.ts`).

import type { AnsweredQuestion, Arrival, KnowledgeId, KnowledgeView, Trail } from './model';
import { NOTHING_BEHIND } from './moves';
import type { AtlasApi } from './ports';
import { ok, type Failure, type Result } from './result';

const NOT_FOUND = 404;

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
});

/** A step the author saw: to `at` (`name`: a star the service does not know); `held`: the service has it. */
interface Step {
  readonly at: KnowledgeId;
  readonly name: string | null;
  readonly held: boolean;
}

/** A write whose answer was lost: a flight that left the service at `before`, or a «Назад». */
type Unsure = { readonly kind: 'flight'; readonly before: KnowledgeId | null } | { readonly kind: 'back' };

const failed = (error: Failure): Result<never> => ({ ok: false, error });
const lost = (result: Result<unknown>): boolean => !result.ok && result.error.status === undefined;

/** What the wrapper knows: the knowledge answers named, which of them the service lacks, the steps seen. */
class PageStars {
  /** The names of the knowledge the answers of this page named. */
  private readonly named = new Map<KnowledgeId, string>();
  /** Of those, the ones the service does not know. */
  private readonly pageOnly = new Map<KnowledgeId, string>();
  /** Where the author is while there are no steps, as the service last said. */
  private here: Trail = { standingAt: null, cameFrom: null };
  /** The answer of a write made with no steps was lost: where the author is is not sure. */
  private doubt = false;
  private base: Trail = this.here;
  private readonly steps: Step[] = [];
  /** Where the service has the author, by the steps it holds. */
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
    const unsettled = await this.settle();
    if (unsettled !== null) return unsettled;
    if (name !== null) {
      this.steps.push({ at: to, name, held: false });
      return this.shown(pageView(to, name));
    }
    const before = this.serviceAt;
    const result = await this.api.fly(to);
    // A flight whose answer was lost stays on the screen (the game says it was not written).
    if (result.ok || lost(result)) this.steps.push({ at: to, name: null, held: before !== to });
    if (!result.ok) {
      if (lost(result)) this.unsure = { kind: 'flight', before };
      return result;
    }
    this.serviceAt = to;
    return this.shown(result.value.knowledge, result.value.firstVisit);
  };

  readonly back = async (): Promise<Result<Arrival>> => {
    if (this.steps.length === 0) return this.passed(await this.api.back(), null);
    const unsettled = await this.settle();
    if (unsettled !== null) return unsettled;
    const top = this.steps.at(-1);
    const below = this.steps.at(-2);
    const to = below?.at ?? this.base.standingAt;
    if (top === undefined || to === null) return NOTHING_BEHIND;
    const name = below?.name ?? null;
    if (top.held) {
      const result = await this.api.back();
      if (!result.ok) {
        if (lost(result)) this.unsure = { kind: 'back' };
        return result;
      }
      this.steps.pop();
      this.serviceAt = result.value.trail.standingAt;
      return this.shown(name === null ? result.value.knowledge : pageView(to, name));
    }
    const view = name === null ? await this.api.knowledge(to) : ok(pageView(to, name));
    if (!view.ok) return view;
    this.steps.pop();
    return this.shown(view.value);
  };

  /** The service's answer while there are no steps: it tells where the author is. */
  private passed(result: Result<Arrival>, to: KnowledgeId | null): Result<Arrival> {
    if (result.ok) {
      this.here = result.value.trail;
      this.doubt = false;
    } else if (lost(result)) {
      this.doubt = true;
      // The game keeps a flight with a lost answer on the screen.
      if (to !== null) this.here = { standingAt: to, cameFrom: this.here.standingAt };
    }
    return result;
  }

  /** The first step the service does not see: the trail as it is now lies under the steps. */
  private async startSteps(): Promise<void> {
    if (this.doubt) {
      const read = await this.api.trail();
      if (read.ok) this.here = read.value;
      this.doubt = !read.ok;
    }
    this.base = this.here;
    this.serviceAt = this.here.standingAt;
  }

  /** Before a write: a write whose answer was lost is settled by the service's trail; its failure if unread. */
  private async settle(): Promise<Result<never> | null> {
    if (this.unsure === null) return null;
    const read = await this.api.trail();
    if (!read.ok) return failed(read.error);
    this.resolve(read.value);
    return null;
  }

  private resolve(service: Trail): void {
    const top = this.steps.at(-1);
    const unsure = this.unsure;
    this.unsure = null;
    this.serviceAt = service.standingAt;
    if (top === undefined || unsure === null) return;
    // A flight was written if the service stands at its star and did not before; a «Назад» was done if
    // the service has left the star (a held step's star always differs from the one before it).
    const held =
      unsure.kind === 'flight'
        ? service.standingAt === top.at && unsure.before !== top.at
        : service.standingAt === top.at;
    this.steps[this.steps.length - 1] = { ...top, held };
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
