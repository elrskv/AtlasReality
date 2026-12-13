// The journey (tasks T18, T19; use cases 3, 4, 8, 9): the sky on entry, flights and «Назад». A flight
// happens on the screen at once — the spark runs, the camera follows, the star kindles on arrival — and
// is written to the trail meanwhile; if the writing fails, the flight stays and a notice says so
// (spec F001, clarification 10). «Назад» returns to the previous star; with nothing behind, the camera
// draws back: star → constellation → sky. Writes to the trail go one at a time, in the order made:
// the service keeps the trail as a stack in its session, and two writes at once could lose one.
import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { CameraRig, MutableVec } from './camera';
import { moveOn, placeStart, remember, returnTo, type Before, type Drawn } from './flightMemory';
import { Framing } from './framing';
import { Hint } from './hint';
import type { PointerKind } from './input';
import { skyBatch } from './layout';
import type {
  ConstellationInfo,
  KnowledgeId,
  KnowledgeView,
  KnownStar,
  LargeArea,
  LinkFamily,
  QuestionId,
  SkySnapshot,
} from './model';
import type { AtlasApi, Haptics } from './ports';
import { placedNear, positionsOf, standAtFirst } from './placing';
import { standingSignals } from './standing';
import { Spark } from './spark';
import { isRefusal } from './result';
import { settleVisit, type Star, type StarStore } from './stars';
import { TrailMarks } from './trailMarks';
import type { Vec3 } from './vec';
import type { Level } from './views';
import { Moves, NOTHING_BEHIND, type ServiceTrail } from './moves';
import { WaysView } from './waysView';
import { familyTo, type WaysMode, type WaysShown } from './ways';

const SKY_BATCH = 'sky';
/** The star the trail stands at when the sky does not show it. */
const RESTORED_BATCH = 'restored';
/** What went wrong in a way the author should be told. */
export type Notice = 'flight-not-written' | 'flight-refused' | 'back-failed';

export class Journey {
  private readonly standing = signal<KnowledgeId | null>(null);
  private readonly came = signal<KnowledgeId | null>(null);
  private readonly view = signal<KnowledgeView | null>(null);
  private readonly routes = signal<readonly ConstellationInfo[]>([]);
  private readonly problem = signal<Notice | null>(null);
  private readonly waysView: WaysView;
  private readonly cardOf = signal<KnowledgeId | null>(null);
  private readonly framing: Framing;
  private readonly spark = new Spark();
  private readonly marks: TrailMarks;
  private readonly hint: Hint;
  private readonly moves = new Moves();

  /** Where the spark of the traveller is; read every frame. */
  readonly traveller: MutableVec = this.spark.at;

  readonly standingAt: ReadonlySignal<KnowledgeId | null> = this.standing;
  readonly cameFrom: ReadonlySignal<KnowledgeId | null> = this.came;
  /** The current star as the service sees it; `null` before it answers or when it could not. */
  readonly knowledge: ReadonlySignal<KnowledgeView | null> = this.view;
  readonly constellations: ReadonlySignal<readonly ConstellationInfo[]> = this.routes;
  /** The star named under the cursor (or by the first tap on the phone). */
  readonly hinted: ReadonlySignal<KnowledgeId | null>;
  /** The large area of the named star, when it is a way from the fog (spec F001, clarification 4). */
  readonly hintedArea: ReadonlySignal<LargeArea | null>;
  readonly notice: ReadonlySignal<Notice | null> = this.problem;
  readonly mode: ReadonlySignal<WaysMode>;
  /** The star whose card the author asked to open. */
  readonly card: ReadonlySignal<KnowledgeId | null> = this.cardOf;
  /** At which of the three distances the camera is, as it was sent: a wide constellation is not the sky. */
  readonly level: ReadonlySignal<Level>;

  /** The name, the large area and the next star of the route of the current star (`standing.ts`). */
  readonly standingName: ReadonlySignal<string>;
  readonly standingArea: ReadonlySignal<LargeArea | null>;
  readonly nextStep: ReadonlySignal<KnowledgeId | null>;
  readonly ways: ReadonlySignal<WaysShown | null>;

  constructor(
    private readonly api: AtlasApi,
    private readonly store: StarStore,
    private readonly camera: CameraRig,
    private readonly haptics: Haptics,
  ) {
    this.marks = new TrailMarks(store, this.spark);
    this.waysView = new WaysView(this.view, store);
    this.mode = this.waysView.mode;
    this.ways = this.waysView.shown;
    this.framing = new Framing(camera);
    this.level = this.framing.level;
    this.hint = new Hint(api);
    this.hinted = this.hint.star;
    this.hintedArea = this.hint.largeArea;
    const said = standingSignals(store, this);
    this.standingName = said.name;
    this.standingArea = said.area;
    this.nextStep = said.next;
  }

  /** Whether the spark is drawn. */
  get travellerShown(): boolean {
    return this.spark.shown;
  }

  /** Show the author's sky (use case 3) and put the camera where the author left off. */
  enter(sky: SkySnapshot): void {
    this.routes.value = sky.constellations;
    this.store.put(SKY_BATCH, skyBatch(sky));
    const standing = sky.standingAt === null ? undefined : this.store.get(sky.standingAt);
    // The trail may stand where the sky shows no star (a visit not kept): the star is asked for.
    if (sky.standingAt !== null && standing === undefined) {
      void this.restore(sky.standingAt);
      void this.learnTrail(sky.standingAt);
    }
    if (standing !== undefined) {
      this.standing.value = standing.id;
      this.spark.place(standing.position);
      this.framing.star(standing.position);
      void this.look(standing.id);
      void this.learnTrail(standing.id);
      return;
    }
    // The sky shows the author standing nowhere: the session's trail is empty (BUG-007).
    if (sky.standingAt === null && !this.moves.made) this.moves.learned({ standingAt: null, cameFrom: null });
    placeStart(sky.constellations, this.store, this.spark, this.framing);
  }

  /**
   * A question was answered (use case 1): `sky` is the author's sky with its constellation. The new stars
   * take their places, the old keep theirs, and the camera comes to the constellation of `questionId`.
   */
  layRoute(sky: SkySnapshot, questionId: QuestionId): void {
    this.routes.value = sky.constellations;
    this.store.put(SKY_BATCH, skyBatch(sky));
    const steps = sky.constellations.find((c) => c.questionId === questionId)?.steps ?? [];
    const positions = positionsOf(this.store, steps);
    if (this.standing.value === null) standAtFirst(sky.constellations, this.store, this.spark);
    // The author is busy elsewhere, or the route has nothing on the sky to look at: the route is only laid.
    if (positions.length === 0 || this.spark.flying || this.cardOf.value !== null) return;
    // The camera is still gliding to a star the author flew to: it is not turned away from it.
    if (this.framing.gliding) return;
    this.framing.constellation(positions);
  }

  /** The screen changed shape: the view of the star, if the hand has not moved it nearer or farther, is framed anew. */
  fit(aspect: number): void {
    const at = this.standing.value;
    this.framing.fit(aspect, at === null ? undefined : this.store.get(at)?.position);
  }

  /**
   * Fly to the star of `id` (use cases 4, 8) and write the flight to the trail. A knowledge the sky does
   * not show (an area) is placed beside the current star from what `known` tells.
   */
  async flyTo(id: KnowledgeId, known?: KnownStar): Promise<void> {
    const star = this.store.get(id) ?? (known === undefined ? undefined : this.placeNear(known));
    if (star !== undefined) await this.go(star);
  }

  /**
   * Fly from the open card to a link of it, and close the card. A knowledge the sky does not show is placed
   * beside the star of the card (or the spark, or where the camera looks).
   */
  flyFromCard(to: KnownStar): void {
    const star = this.store.get(to.id) ?? this.placeNear(to, this.cardOf.value);
    if (star === undefined) return;
    this.cardOf.value = null;
    void this.go(star);
  }

  /** The flight to `star`, which the sky may not have yet. */
  private async go(star: Star): Promise<void> {
    const id = star.id;
    const created = this.store.get(id) === undefined;
    this.hint.name(null, null);
    if (id === this.standing.value) {
      this.framing.star(star.position);
      return;
    }
    const by = this.moves.standingFlight;
    const move = this.moves.flight();
    const before = remember(this.standing.value, this.came.value, by, this.spark, this.framing);
    const threaded = this.travel(star, familyTo(this.view.value, id));
    this.store.expectVisit(id);
    const result = await this.moves.write(() => this.api.fly(id).then(settleVisit(this.store, id)));
    this.moves.flightAnswered(result, move);
    if (!result.ok) {
      // The flight stays on the screen; the author is told even if they have flown on since.
      // Only a refusal by the service is final; no answer, a gateway or a failure of the service is not.
      const refused = isRefusal(result.error);
      this.problem.value = refused ? 'flight-refused' : 'flight-not-written';
      if (refused) this.undo(id, before, move, { created, threaded });
      else if (this.standing.value === id) await this.look(id);
      return;
    }
    const { trail, knowledge, firstVisit } = result.value;
    // The trail takes the knowledge landed on even when the author has moved on since.
    const landed = knowledge.star.id === id ? star : this.marks.renameTo(star, knowledge, firstVisit);
    // A move made after this one is the author's latest wish (the same star may be asked twice); a
    // «Назад» queued behind goes on from the knowledge landed on.
    if (landed.id !== id && this.standing.value === id) this.standing.value = landed.id;
    if (!this.moves.isLatest(move)) return;
    if (landed.id !== id) moveOn(landed, star, this.spark, this.store, this.framing);
    this.came.value = trail.cameFrom;
    this.show(knowledge);
  }

  /**
   * The service refused flight `move` to `id`: the traveller goes back to where the service has it, and
   * the flight leaves the trail (a star made up for it is no star of the atlas).
   * @param drawn what the flight drew on the trail: a star made up for it, a thread of its own
   */
  private undo(id: KnowledgeId, began: Before, move: number, drawn: Drawn): void {
    const flownOn = this.moves.flownSince(move);
    this.moves.refuse(move);
    if (flownOn) this.moves.passOver(move, began);
    const before = this.moves.origin(began);
    // The author has come to this star again by a later flight: it is on the trail by that flight.
    if (flownOn && this.standing.value === id) return;
    if (drawn.created) this.marks.forget(id);
    else if (drawn.threaded) this.marks.unpass(began.at, id);
    // The author has flown elsewhere since: that stays.
    if (flownOn) return;
    // A «Назад» answered meanwhile may have moved the service from where the flight began. Where an
    // answer was lost (or none came yet), the sky goes back where the flight began and asks the trail:
    // that may be another refused star.
    const known = this.moves.serviceTrail;
    this.standAt(known ?? { standingAt: before.at, cameFrom: before.came }, before);
    if (known === null) void this.askWhere(move, before);
  }

  /** Where the service has the author was not known when flight `move` was refused: the trail tells. */
  private async askWhere(move: number, before: Before): Promise<void> {
    const result = await this.moves.write(() => this.api.trail());
    if (!result.ok || this.moves.flownSince(move)) return;
    this.moves.learned(result.value);
    if (result.value.standingAt !== this.standing.value) this.standAt(result.value, before);
    else this.came.value = result.value.cameFrom;
  }

  /** Stand where the service has the author; `before` places the spark if the sky lacks that star. */
  private standAt(at: ServiceTrail, before: Before): void {
    this.moves.settled();
    this.standing.value = at.standingAt;
    this.came.value = at.cameFrom;
    const shown = returnTo(at.standingAt, before, this.store, this.spark, this.framing);
    if (shown !== null) void this.look(shown);
  }

  /** «Назад» (use case 9): the previous star, or one distance back when there is none. */
  async back(): Promise<void> {
    // Where the camera was sent tells the level, unless the hand has moved it nearer or farther since.
    const level = this.framing.heading();
    if (level !== 'star' || this.standing.value === null) {
      this.framing.drawBack(level, this.standing.value, this.routes.value, this.store);
      return;
    }
    const { move, on } = this.moves.back();
    await this.moves.write(async () => {
      // The flight this was pressed after was refused while it waited: the traveller is back already.
      if (this.moves.takeRefused(on)) return;
      // Read before the answer: the trail showed nothing behind, and no flight was written since. Then the
      // service is not asked: it would only refuse (BUG-007).
      const result = this.moves.nothingBehind ? NOTHING_BEHIND : await this.api.back();
      this.moves.backAnswered(result, move);
      // A flight made after this is the author's latest wish. A later «Назад» goes on from here: it waits
      // behind this one at the service too.
      if (this.moves.flownSince(move)) return;
      if (!result.ok) {
        if (result.error.code === 'nothing-behind') {
          this.came.value = null;
          this.framing.drawBack('star', this.standing.value, this.routes.value, this.store);
        } else this.problem.value = 'back-failed';
        // A flight answered while this waited was not shown: it was not the latest move.
        const at = this.standing.value;
        if (this.view.value === null && at !== null) void this.look(at);
        return;
      }
      const { trail, knowledge } = result.value;
      this.arriveBack(trail.standingAt, trail.cameFrom, knowledge);
      this.moves.settled();
    });
  }

  /** A click or tap on `id` (`null` — on empty sky). On the phone the first tap names, the second flies. */
  tap(id: KnowledgeId | null, kind: PointerKind): void {
    if (id !== null && (kind === 'mouse' || this.hint.star.value === id)) void this.flyTo(id);
    else this.hover(id);
  }

  /** The mouse is over `id` (`null` — over empty sky). */
  hover(id: KnowledgeId | null): void {
    this.hint.name(id, this.view.value);
  }

  /** Ask for the card of `id`, or of the current star. */
  openCard(id: KnowledgeId | null): void {
    this.cardOf.value = id ?? this.standing.value;
  }

  closeCard(): void {
    this.cardOf.value = null;
  }

  setMode(mode: WaysMode): void {
    this.waysView.setMode(mode);
  }

  /** «Другие пути»: the next three. */
  moreWays(): void {
    this.waysView.more();
  }

  dismissNotice(): void {
    this.problem.value = null;
  }

  /** Advance by `seconds`: the camera, and the spark of a flight; kindle the star on arrival. */
  update(seconds: number): void {
    this.camera.update(seconds);
    this.framing.refresh(this.store, this.standing.value);
    const arrived = this.spark.update(seconds);
    if (arrived === null) return;
    this.store.kindle(arrived);
    this.haptics.arrive();
  }

  /** The service moved the author back to `to`: go there, placing the star if the sky lacks it. */
  private arriveBack(to: KnowledgeId | null, cameFrom: KnowledgeId | null, view: KnowledgeView): void {
    const star = to === null ? undefined : (this.store.get(to) ?? this.placeNear(view.star));
    if (star === undefined) {
      this.framing.drawBack('star', this.standing.value, this.routes.value, this.store);
      return;
    }
    this.travel(star, null);
    this.came.value = cameFrom;
    this.show(view);
  }

  /** Stand at knowledge `id`, which the sky does not show, once the service has told about it. */
  private async restore(id: KnowledgeId): Promise<void> {
    const result = await this.api.knowledge(id);
    // The author has moved meanwhile, or the knowledge is not to be had: the sky stays as it is.
    if (!result.ok || this.moves.made || this.standing.value !== null) return;
    const view = result.value;
    const lone = { constellations: [], stars: [{ ...view.star, visited: true }], standingAt: null };
    this.store.put(RESTORED_BATCH, skyBatch(lone));
    const star = this.store.get(view.star.id);
    if (star === undefined) return;
    this.standing.value = star.id;
    this.spark.place(star.position);
    this.framing.star(star.position);
    this.show(view);
  }

  /**
   * A star for `basics` as a way would stand beside `near`, the current star, the spark or the camera's
   * target; how general it is, nobody has told yet.
   */
  /** `basics` may be a loaded knowledge (`KnowledgeBasics`): `placedNear` then keeps its generality (§143). */
  private placeNear(basics: KnownStar, near: KnowledgeId | null = null): Star | undefined {
    const stars = [near, this.standing.value].map((id) => (id === null ? undefined : this.store.get(id)));
    const { x, y, z } = this.spark.at;
    const fallback: Vec3 = this.spark.shown ? [x, y, z] : this.camera.lookingAt();
    return placedNear(stars.find((s) => s !== undefined)?.position ?? fallback, basics, this.store);
  }

  /** The trail knows where the author came from; the sky shows only where they stand. Failure is no matter. */
  private async learnTrail(at: KnowledgeId): Promise<void> {
    const result = await this.api.trail();
    if (!result.ok || this.moves.made || result.value.standingAt !== at) return;
    this.moves.learned(result.value);
    this.came.value = result.value.cameFrom;
  }

  /** Leave the current star for `star`: the spark, the camera, the thread behind. Whether a new thread was drawn. */
  private travel(star: Star, family: LinkFamily | null): boolean {
    const fromId = this.standing.value;
    const from = fromId === null ? undefined : this.store.get(fromId);
    const cut = this.spark.start(from?.position ?? this.camera.lookingAt(), star.position, star.id);
    // A flight cut short by another still arrived: the visit is written.
    if (cut !== null) this.store.kindle(cut);
    this.standing.value = star.id;
    this.came.value = fromId;
    this.view.value = null;
    this.problem.value = null;
    const threaded = this.marks.pass(fromId, star, family);
    this.waysView.clear();
    this.framing.star(star.position);
    return threaded;
  }

  private async look(id: KnowledgeId): Promise<void> {
    const result = await this.api.knowledge(id);
    if (result.ok && this.standing.value === id) this.show(result.value);
  }

  /** The star shown now has a newer knowledge (a card was written, a check finished): its ways are drawn anew. */
  refresh(view: KnowledgeView): void {
    if (this.view.value?.star.id === view.star.id) this.show(view);
  }

  private show(view: KnowledgeView): void {
    this.view.value = view;
    this.waysView.reset();
  }
}
