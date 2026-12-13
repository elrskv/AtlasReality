// Stars the service does not know (BUG-017, criterion 11). An answer the service did not keep (a dry run)
// may name a knowledge it made for the answer; that knowledge was rolled back with it, and the service
// answers 404 for it — also to a flight there, which the sky would take for a refusal and undo. Such a
// star is flown to on the page only: the game's port is wrapped, and the wrapper answers the flight
// itself, and «Назад» from that star too — back where the flight began, where the service still has the
// author, as it wrote nothing. The game itself does not tell such stars apart.
//
// A star is known to be one when an answer of this page named it and the service then said 404 for it
// (the sky asks for every star of an unkept answer it lacks, `unsavedRoutes.ts`).

import type { AnsweredQuestion, Arrival, KnowledgeId, KnowledgeView, Trail } from './model';
import { NOTHING_BEHIND } from './moves';
import type { AtlasApi } from './ports';
import { ok, type Result } from './result';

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

/** A flight made on the page: to `at`, begun where the trail was. */
interface PageFlight {
  readonly at: KnowledgeId;
  readonly began: Trail;
}

/** What the wrapper knows: the knowledge answers named, which of them the service lacks, the page's flights. */
class PageStars {
  /** The names of the knowledge the answers of this page named. */
  private readonly named = new Map<KnowledgeId, string>();
  /** Of those, the ones the service does not know. */
  private readonly pageOnly = new Map<KnowledgeId, string>();
  private readonly flights: PageFlight[] = [];
  /** Where the author is, as the last arrival or reading of the trail said. */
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
    if (result.ok) this.here = result.value;
    return result;
  };

  readonly fly = (to: KnowledgeId): Promise<Result<Arrival>> => {
    const name = this.pageOnly.get(to);
    if (name === undefined) return this.api.fly(to).then(this.arrived);
    this.flights.push({ at: to, began: this.here });
    this.here = { standingAt: to, cameFrom: this.here.standingAt };
    return Promise.resolve(this.landed(pageView(to, name)));
  };

  readonly back = async (): Promise<Result<Arrival>> => {
    const last = this.flights.at(-1);
    if (last === undefined || last.at !== this.here.standingAt) return this.api.back().then(this.arrived);
    this.flights.pop();
    const to = last.began.standingAt;
    if (to === null) return NOTHING_BEHIND;
    this.here = last.began;
    const name = this.pageOnly.get(to);
    const view = name === undefined ? await this.api.knowledge(to) : ok(pageView(to, name));
    return view.ok ? this.landed(view.value) : view;
  };

  private readonly arrived = (result: Result<Arrival>): Result<Arrival> => {
    if (result.ok) this.here = result.value.trail;
    return result;
  };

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
