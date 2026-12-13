// Stars the service does not know (BUG-017, criterion 11). An answer the service did not keep (a dry run)
// may name a knowledge it made for the answer; that knowledge was rolled back with it, and the service
// answers 404 for it — also to a flight there, which the sky would take for a refusal and undo. Such a
// star is flown to on the page only: the game's port is wrapped, and the wrapper answers the flight
// itself, and «Назад» from that star too — back where the flight began, where the service still has the
// author, as it wrote nothing. The game itself does not tell such stars apart.
//
// The trail the author sees keeps such a star between the stars the service knows. A flight from it to a
// known star is written by the service as a flight from the star before it; the wrapper says the author
// came from the page's star, and «Назад» from there moves the service back and stands on the page's star.
//
// A star is known to be one when an answer of this page named it and the service then said 404 for it
// (the sky asks for every star of an unkept answer it lacks, `unsavedRoutes.ts`).

import type { AnsweredQuestion, Arrival, KnowledgeId, KnowledgeView, Trail } from './model';
import { NOTHING_BEHIND } from './moves';
import type { AtlasApi } from './ports';
import { ok, type Result } from './result';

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
});

/**
 * A step of the trail the service does not see. `page`: a flight to a page's star `at`, begun at `began`.
 * `crossing`: a flight from a page's star (the author stood at `from`, seeing `view`) to `at`, a star the
 * service knows.
 */
type Step =
  | { readonly kind: 'page'; readonly at: KnowledgeId; readonly began: Trail }
  | {
      readonly kind: 'crossing';
      readonly at: KnowledgeId;
      readonly from: Trail;
      readonly view: KnowledgeView;
    };

/** What the wrapper knows: the knowledge answers named, which of them the service lacks, the page's steps. */
class PageStars {
  /** The names of the knowledge the answers of this page named. */
  private readonly named = new Map<KnowledgeId, string>();
  /** Of those, the ones the service does not know. */
  private readonly pageOnly = new Map<KnowledgeId, string>();
  private readonly steps: Step[] = [];
  /** Where the author is on the trail they see, as the last arrival or reading of the trail said. */
  private here: Trail = { standingAt: null, cameFrom: null };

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
    // The service's trail is the author's only while the page has no steps of its own.
    if (result.ok && this.steps.length === 0) this.here = result.value;
    return result;
  };

  readonly fly = async (to: KnowledgeId): Promise<Result<Arrival>> => {
    const name = this.pageOnly.get(to);
    if (name !== undefined) {
      this.steps.push({ kind: 'page', at: to, began: this.here });
      this.here = { standingAt: to, cameFrom: this.here.standingAt };
      return this.landed(pageView(to, name));
    }
    const at = this.here.standingAt;
    const onPage = at === null ? undefined : this.pageOnly.get(at);
    const result = await this.api.fly(to);
    if (result.ok && at !== null && onPage !== undefined) {
      this.steps.push({ kind: 'crossing', at: to, from: this.here, view: pageView(at, onPage) });
    }
    return this.arrived(result);
  };

  readonly back = async (): Promise<Result<Arrival>> => {
    const last = this.steps.at(-1);
    if (last === undefined || last.at !== this.here.standingAt) return this.arrived(await this.api.back());
    return last.kind === 'page' ? this.backFromPage(last) : this.backOverCrossing(last);
  };

  /** «Назад» from a page's star: to where its flight began, once that star can be shown. */
  private async backFromPage(step: Step & { kind: 'page' }): Promise<Result<Arrival>> {
    const to = step.began.standingAt;
    if (to === null) return NOTHING_BEHIND;
    const name = this.pageOnly.get(to);
    const view = name === undefined ? await this.api.knowledge(to) : ok(pageView(to, name));
    if (!view.ok) return view;
    this.steps.pop();
    this.here = step.began;
    return this.landed(view.value);
  }

  /** «Назад» to a page's star: the service goes back to the star before it, the author to the page's star. */
  private async backOverCrossing(step: Step & { kind: 'crossing' }): Promise<Result<Arrival>> {
    const result = await this.api.back();
    if (!result.ok && result.error.code !== NOTHING_BEHIND_CODE) return result;
    this.steps.pop();
    this.here = step.from;
    return this.landed(step.view);
  }

  /** The service's arrival as the author sees it: at a crossing's star, the author came from the page's star. */
  private arrived(result: Result<Arrival>): Result<Arrival> {
    if (!result.ok) return result;
    const last = this.steps.at(-1);
    const at = result.value.trail.standingAt;
    const trail =
      last?.kind === 'crossing' && last.at === at
        ? { standingAt: at, cameFrom: last.from.standingAt }
        : result.value.trail;
    this.here = trail;
    return ok({ ...result.value, trail });
  }

  private landed(knowledge: KnowledgeView): Result<Arrival> {
    return ok({ trail: this.here, knowledge, firstVisit: false });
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
