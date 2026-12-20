// Stars the service does not know (BUG-017, criterion 11). An answer the service did not keep (a dry run)
// may name a knowledge it made for the answer; that knowledge was rolled back with it, and the service
// answers 404 for it — also to a flight there, which the sky would take for a refusal and undo. Such a
// star is flown to on the page only: the game's port is wrapped, and the wrapper answers the flight
// itself. The game itself does not tell such stars apart.
//
// From the first flight to such a star until «Назад» comes back past it, nothing is written to the service
// (Fable's review of the BUG-017 fix, 13 December: mirroring the service's trail through lost answers went
// wrong four rounds running; with no writes there is nothing to lose or settle). Flights there only read
// the knowledge, «Назад» walks the steps the author saw, and the service's trail waits where the author
// left it (`base`). Page's stars exist only on a dry page, where the service rolls visits back anyway; a
// reload in that stretch comes back to the star before it. With the steps gone, everything goes to the
// service as it is.
//
// A star is known to be one when an answer of this page named it and the service then said 404 for it —
// for the knowledge (the sky asks for every star of an unkept answer it lacks, `unsavedRoutes.ts`) or for
// the flight itself.

import type {
  AnsweredQuestion,
  Arrival,
  KnowledgeId,
  KnowledgeView,
  SkySnapshot,
  Trail,
} from '../core/model';
import { NOTHING_BEHIND } from './moves';
import type { AtlasApi } from '../core/ports';
import { isRefusal, ok, type Failure, type Result } from '../core/result';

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
  // Spec F002: no card is being written for a star the service does not know; 8 s is the service's default.
  cardWriting: false,
  linksWriting: false,
  linksAsk: false,
  cardWritingP50Seconds: 8,
  trial: null,
  // Spec F002 1.1 (§161): the window offers no «Написать карточку» here — the service would answer 404.
  pageOnly: true,
});

/** A step the author saw, written nowhere: to `at`; `name` when the service does not know it. */
interface Step {
  readonly at: KnowledgeId;
  readonly name: string | null;
}

const failed = (error: Failure): Result<never> => ({ ok: false, error });
const notFound = (result: Result<unknown>): boolean => !result.ok && result.error.status === NOT_FOUND;

/** What the wrapper knows: the knowledge answers named, which of them the service lacks, the steps seen. */
class PageStars {
  /** The names of the knowledge the answers of this page named. */
  private readonly named = new Map<KnowledgeId, string>();
  /** Of those, the ones the service does not know. */
  private readonly pageOnly = new Map<KnowledgeId, string>();
  /** Where the author is while there are no steps, as the game shows it. */
  private here: Trail = { standingAt: null, cameFrom: null };
  /** Whether the service has told where the author is (a trail read or an arrival) since its last unknown write. */
  private told = false;
  /** Writes sent to the service: a trail read begun before the last one is out of date. */
  private writes = 0;
  /** Where the author was when the steps began: the service still has them there. */
  private base: Trail = this.here;
  private readonly steps: Step[] = [];
  /** The stars the author has been to, as far as the page has heard: no first visit there again. */
  private readonly burnt = new Set<KnowledgeId>();

  constructor(private readonly api: AtlasApi) {}

  readonly sky = async (): Promise<Result<SkySnapshot>> => {
    const result = await this.api.sky();
    if (result.ok) for (const star of result.value.stars) if (star.visited) this.burnt.add(star.id);
    return result;
  };

  readonly heard = (result: Result<AnsweredQuestion>): Result<AnsweredQuestion> => {
    if (result.ok) for (const step of result.value.route) this.named.set(step.knowledge, step.name);
    return result;
  };

  readonly knowledge = async (id: KnowledgeId): Promise<Result<KnowledgeView>> => {
    const known = this.pageOnly.get(id);
    if (known !== undefined) return ok(pageView(id, known));
    const result = await this.api.knowledge(id);
    this.learn(id, result);
    return result;
  };

  readonly trail = async (): Promise<Result<Trail>> => {
    if (this.steps.length > 0) return ok(this.seen());
    const writes = this.writes;
    const result = await this.api.trail();
    // A reading the steps began after, or a write was sent after, tells of a place the author has left.
    if (result.ok && writes === this.writes && this.steps.length === 0) {
      this.here = result.value;
      this.told = true;
    }
    return result;
  };

  readonly fly = async (to: KnowledgeId): Promise<Result<Arrival>> => {
    if (this.steps.length === 0 && !this.pageOnly.has(to)) {
      this.writes += 1;
      const result = await this.api.fly(to);
      this.learn(to, result);
      if (!this.pageOnly.has(to)) return this.passed(result, to);
    }
    if (this.steps.length === 0) await this.begin();
    return this.step(to);
  };

  readonly back = async (): Promise<Result<Arrival>> => {
    if (this.steps.length === 0) {
      this.writes += 1;
      return this.passed(await this.api.back(), null);
    }
    const below = this.steps.at(-2);
    // Leaving the steps for the service's trail: it must be known where the service has the author (the
    // trail could not be read when the steps began, after an unknown write); until then the author stays.
    if (below === undefined && !this.told) {
      const read = await this.api.trail();
      if (!read.ok) return read;
      this.base = read.value;
      this.told = true;
    }
    const to = below?.at ?? this.base.standingAt;
    if (to === null) {
      // Nothing behind the first step: the steps end here, and the next flight goes to the service, which
      // has the author nowhere, as the game now does.
      this.steps.pop();
      this.here = this.base;
      return NOTHING_BEHIND;
    }
    const view = await this.knowledge(to);
    // The author stays until the star behind can be shown, and the next «Назад» tries again.
    if (!view.ok) return view;
    this.steps.pop();
    const arrival = this.shown(view.value);
    // Back at the first step with nothing behind it: the game asks no further «Назад» there (nothing is
    // behind), so the steps end here and the next flight goes to the service.
    if (this.steps.length === 1 && this.base.standingAt === null) this.steps.length = 0;
    if (this.steps.length === 0) this.here = this.base;
    return arrival;
  };

  /** A flight in the stretch: the knowledge is read, and the step is the author's only. */
  private async step(to: KnowledgeId): Promise<Result<Arrival>> {
    const view = await this.knowledge(to);
    if (view.ok) {
      // An old number comes back as the knowledge it was merged into. A first visit, as the service would
      // say it, to a star it knows that the author has not been to.
      const at = view.value.star.id;
      const name = this.pageOnly.get(at) ?? null;
      const first = name === null && !this.burnt.has(at);
      this.burnt.add(at);
      this.steps.push({ at, name });
      return this.shown(view.value, first);
    }
    // This very read may have found it to be the page's.
    const learnt = this.pageOnly.get(to);
    if (learnt !== undefined) {
      this.steps.push({ at: to, name: learnt });
      return this.shown(pageView(to, learnt));
    }
    // The game keeps a flight that failed without a refusal on the screen, and so does the trail.
    if (!isRefusal(view.error)) this.steps.push({ at: to, name: null });
    return failed(view.error);
  }

  /** A 404 for a knowledge an answer of this page named: the service does not know it. */
  private learn(id: KnowledgeId, result: Result<unknown>): void {
    const name = this.named.get(id);
    if (notFound(result) && name !== undefined) this.pageOnly.set(id, name);
  }

  /** The service's answer while there are no steps: the game shows the author where it says. */
  private passed(result: Result<Arrival>, to: KnowledgeId | null): Result<Arrival> {
    if (result.ok) {
      this.here = result.value.trail;
      this.told = true;
      this.burnt.add(result.value.knowledge.star.id);
    } else if (!isRefusal(result.error)) {
      // The game keeps a flight that may have been written on the screen; the trail, read before the steps
      // begin, says whether it was (clarification 10).
      if (to !== null) {
        this.here = { standingAt: to, cameFrom: this.here.standingAt };
        // The game lit it on landing; a step there later is no first visit to show.
        this.burnt.add(to);
      }
      this.told = false;
    }
    return result;
  }

  /**
   * The first step: the trail lies under the steps — read first if the service has not told it since its
   * last unknown write; if it cannot be read, the trail as the game shows it.
   */
  private async begin(): Promise<void> {
    if (!this.told) await this.trail();
    this.base = this.here;
  }

  /** The trail the author sees: the top two steps, or what lay under them. */
  private seen(): Trail {
    const n = this.steps.length;
    const top = this.steps.at(-1);
    if (top === undefined) return this.base;
    return { standingAt: top.at, cameFrom: n >= 2 ? (this.steps[n - 2]?.at ?? null) : this.base.standingAt };
  }

  private shown(knowledge: KnowledgeView, firstVisit = false): Result<Arrival> {
    return ok({ trail: this.seen(), knowledge, firstVisit });
  }
}

/** The wrapped port, and the way a trial answer found again after a reload is made known to it. */
export interface PageApi extends AtlasApi {
  /**
   * A trial (`?dry`) answer kept by the browser comes back after a reload: the page has not heard it from the
   * service, so it is told here, before the sky is read for it. Its stars the service lacks (it asks 404 for
   * them) are then the page's, and the transfer to them writes nothing to the service (plan, item 4).
   */
  adoptDry(answer: AnsweredQuestion): void;
}

/** `api`, with the stretch over the stars the service does not know made on the page. */
export function withPageStars(api: AtlasApi): PageApi {
  const page = new PageStars(api);
  return {
    adoptDry: (answer) => {
      page.heard(ok(answer));
    },
    ...api,
    sky: page.sky,
    ask: (question, submission) => api.ask(question, submission).then(page.heard),
    askNext: (id, n, submission) => api.askNext(id, n, submission).then(page.heard),
    bySubmission: (submission, timeoutMs) => api.bySubmission(submission, timeoutMs).then(page.heard),
    knowledge: page.knowledge,
    trail: page.trail,
    fly: page.fly,
    back: page.back,
  };
}
