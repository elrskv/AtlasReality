// The journey (tasks T18, T19; use cases 3, 4, 8, 9): the sky on entry, flights and «Назад». A flight
// happens on the screen at once — the spark runs, the camera follows, the star kindles on arrival — and
// is written to the trail meanwhile; if the writing fails, the flight stays and a notice says so
// (spec F001, clarification 10). «Назад» returns to the previous star; with nothing behind, the camera
// draws back: star → constellation → sky. Writes to the trail go one at a time, in the order made:
// the service keeps the trail as a stack in its session, and two writes at once could lose one.
import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { FlightAnswer, FlightTiming } from '../reveal/answerReveal';
import { backMove, undraw, type BackHost } from './backMove';
import type { CameraRig, MutableVec } from '../camera/camera';
import { FlightEvents } from '../core/flightEvents';
import * as memory from './flightMemory';
import { Framing } from '../camera/framing';
import { Hint } from './hint';
import type { PointerKind } from '../input/input';
import { skyBatch } from '../camera/layout';
import type {
  ConstellationInfo,
  KnowledgeId,
  KnowledgeView,
  KnownStar,
  LargeArea,
  LinkFamily,
  QuestionId,
  SkySnapshot,
} from '../core/model';
import { positionsOf } from '../camera/placing';
import type { AtlasApi, Haptics } from '../core/ports';
import { standingSignals, type RouteChoice } from './standing';
import { Spark } from '../camera/spark';
import type { Vec3 } from '../core/vec';
import { isRefusal } from '../core/result';
import { settleVisit, type Star, type StarStore } from '../sky/stars';
import { TrailCheck } from './trailCheck';
import { TrailMarks } from './trailMarks';
import type { Level } from '../camera/views';
import { Moves, type ServiceTrail } from './moves';
import { unconfirmed, type Notice } from './flightNotice';
import { WaysView } from './waysView';
import { familyTo, type WaysMode, type WaysShown } from '../sky/ways';

const SKY_BATCH = 'sky';
export type { Notice };

export class Journey {
  private readonly standing = signal<KnowledgeId | null>(null);
  private readonly came = signal<KnowledgeId | null>(null);
  private readonly view = signal<KnowledgeView | null>(null);
  private readonly routes = signal<readonly ConstellationInfo[]>([]);
  private readonly problem = signal<Notice | null>(null);
  private readonly waysView: WaysView;
  private readonly cardOf = signal<KnowledgeId | null>(null);
  private readonly spark = new Spark();
  private readonly marks: TrailMarks;
  private readonly hint: Hint;
  private readonly moves = new Moves();
  private readonly check: TrailCheck;
  private readonly backHost: BackHost;

  /** Where the camera is sent: the answer reveal frames the route and comes to a star through it. */
  readonly framing: Framing;
  /** The flights the service confirmed, from the star left to the knowledge landed on. */
  readonly flights = new FlightEvents();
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
    choice: RouteChoice, // the route «Дальше по маршруту» follows; the labels read the same (BUG-018)
  ) {
    this.marks = new TrailMarks(store, this.spark);
    this.check = new TrailCheck(api, this.moves, store);
    this.waysView = new WaysView(this.view, store);
    this.mode = this.waysView.mode;
    this.ways = this.waysView.shown;
    this.framing = new Framing(camera);
    this.level = this.framing.level;
    this.hint = new Hint(api);
    this.hinted = this.hint.star;
    this.hintedArea = this.hint.largeArea;
    const said = standingSignals(store, this, choice);
    this.standingName = said.name;
    this.standingArea = said.area;
    this.nextStep = said.next;
    this.backHost = {
      ...{ moves: this.moves, check: this.check, api, store, spark: this.spark, framing: this.framing },
      ...{ marks: this.marks, standing: this.standing, came: this.came, problem: this.problem },
      ...{ view: this.view, routes: this.routes },
      standAt: (at, before) => {
        this.standAt(at, before);
      },
      look: (id) => this.look(id),
      travel: (star, family) => this.travel(star, family),
      show: (view) => {
        this.show(view);
      },
      placeNear: (basics) => this.placeNear(basics),
    };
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
    if (sky.standingAt !== null) void memory.learnTrail(this.check, this.came, sky.standingAt);
    if (standing === undefined) {
      // The trail may stand where the sky shows no star (a visit not kept): the star is asked for.
      if (sky.standingAt !== null) void this.restore(sky.standingAt);
      // The sky shows the author standing nowhere: the session's trail is empty (BUG-007).
      else if (!this.moves.made) this.moves.learned({ standingAt: null, cameFrom: null });
      memory.placeStart(sky.constellations, this.store, this.spark, this.framing);
      return;
    }
    this.standing.value = standing.id;
    this.spark.place(standing.position);
    this.framing.star(standing.position);
    void this.look(standing.id);
  }

  /**
   * A question was answered (use case 1): `sky` is the author's sky with its constellation. The new stars
   * take their places, the old keep theirs, and the camera comes to the constellation of `questionId`.
   */
  layRoute(sky: SkySnapshot, questionId: QuestionId): void {
    this.routes.value = sky.constellations;
    this.store.put(SKY_BATCH, skyBatch(sky));
    const { store, spark, framing } = this;
    const busy = spark.flying || this.cardOf.value !== null;
    memory.layRoute(sky.constellations, questionId, { store, spark, framing }, this.standing.value, busy);
  }

  /** The screen changed shape: the view of the star, if the hand has not moved it nearer or farther, is framed anew. */
  fit(aspect: number): void {
    const at = this.standing.value;
    this.framing.fit(aspect, at === null ? undefined : this.store.get(at)?.position);
  }

  /**
   * Lay the constellations of `sky` on the stars, without moving the camera (the answer reveal does that, in
   * its own times): the places of the stars of `questionId`, in route order.
   */
  lay(sky: SkySnapshot, questionId: QuestionId): readonly Vec3[] {
    this.routes.value = sky.constellations;
    this.store.put(SKY_BATCH, skyBatch(sky));
    const steps = sky.constellations.find((c) => c.questionId === questionId)?.steps ?? [];
    return positionsOf(this.store, steps);
  }

  /** A flight or the camera's glide to a star is under way: the sky is not at rest. */
  get flying(): boolean {
    return this.spark.flying || this.framing.gliding;
  }

  /** Settles when the spark's run under way is over (it arrived, or another flight cut it): the visible arrival. */
  landed(): Promise<void> {
    return this.spark.ended();
  }

  /**
   * Fly to the star of `id` (use cases 4, 8) and write the flight to the trail. A knowledge the sky does
   * not show (an area) is placed beside the current star from what `known` tells. `timing` gives the spark
   * and the camera their own time (the transfer of the answer reveal). The answer is the service's word.
   */
  async flyTo(id: KnowledgeId, known?: KnownStar, timing?: FlightTiming): Promise<FlightAnswer> {
    const star = this.store.get(id) ?? (known === undefined ? undefined : this.placeNear(known));
    return star === undefined ? 'refused' : this.go(star, timing);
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
  private async go(star: Star, timing?: FlightTiming): Promise<FlightAnswer> {
    const id = star.id;
    const created = this.store.get(id) === undefined;
    this.hint.name(null, null);
    if (id === this.standing.value) {
      this.framing.star(star.position, timing?.seconds);
      return 'ok';
    }
    // The flight that put the author here is read before this one begins.
    const [by, move] = [this.moves.standingFlight, this.moves.flight()];
    // The reveal's transfer goes back to the view from before its gather (`timing.view`), not the route's framing.
    const { view } = timing ?? {};
    const before = memory.remember(this.standing.value, this.came.value, by, this.spark, this.framing, view);
    const threaded = this.travel(star, familyTo(this.view.value, id), timing?.seconds);
    this.store.expectVisit(id);
    const call = () => this.api.fly(id).then(settleVisit(this.store, id));
    const drawn = { created, threaded };
    const result = await this.moves.write(() => this.check.flight(id, before, drawn, call));
    if (result === null) {
      // A move made after this one is the author's latest wish: the screen is not changed for this.
      if (!this.moves.isLatest(move)) return 'ok';
      this.came.value = this.moves.serviceTrail?.cameFrom ?? null;
      if (this.standing.value === id) await this.look(id);
      return 'ok';
    }
    this.moves.flightAnswered(result, move);
    if (!result.ok) {
      // The flight stays on screen and the author is told, even after flying on. Only a refusal is final.
      const refused = isRefusal(result.error);
      this.problem.value = refused ? 'flight-refused' : unconfirmed('flight', result.error);
      if (refused) this.undo(id, before, move, drawn);
      else if (this.standing.value === id) await this.look(id);
      return refused ? 'refused' : 'unconfirmed';
    }
    const { trail, knowledge, firstVisit } = result.value;
    // The trail takes the knowledge landed on even when the author has moved on since.
    const landed = knowledge.star.id === id ? star : this.marks.renameTo(star, knowledge, firstVisit);
    // A move made after this one is the author's latest wish (the same star may be asked twice); a
    // «Назад» queued behind goes on from the knowledge landed on.
    if (landed.id !== id && this.standing.value === id) this.standing.value = landed.id;
    this.flights.report(before.at, landed.id); // confirmed: the route walked moves only now
    if (!this.moves.isLatest(move)) return 'ok';
    if (landed.id !== id) memory.moveOn(landed, star, this.spark, this.store, this.framing);
    this.came.value = trail.cameFrom;
    this.show(knowledge);
    return 'ok';
  }

  /**
   * The service refused flight `move` to `id`: the traveller goes back to where the service has it, and
   * the flight leaves the trail (a star made up for it is no star of the atlas).
   * @param drawn what the flight drew on the trail: a star made up for it, a thread of its own
   */
  private undo(id: KnowledgeId, began: memory.Before, move: number, drawn: memory.Drawn): void {
    const flownOn = this.moves.flownSince(move);
    this.moves.refuse(move);
    if (flownOn) this.moves.passOver(move, began);
    const before = this.moves.origin(began);
    // The author has come to this star again by a later flight: it is on the trail by that flight.
    if (flownOn && this.standing.value === id) return;
    undraw(this.marks, { star: id, from: began.at, drawn });
    // The author has flown elsewhere since: that stays.
    if (flownOn) return;
    // A «Назад» answered meanwhile may have moved the service; with no answer known, the sky goes back
    // where the flight began and asks the trail: that may be another refused star.
    const known = this.moves.serviceTrail;
    this.standAt(known ?? { standingAt: before.at, cameFrom: before.came }, before);
    if (known === null) void this.askWhere(move, before);
  }

  /** Where the service has the author was not known when flight `move` was refused: the trail tells. */
  private async askWhere(move: number, before: memory.Before): Promise<void> {
    const trail = await this.moves.write(() => this.check.where(move));
    if (trail === null) return;
    if (trail.standingAt !== this.standing.value) this.standAt(trail, before);
    else this.came.value = trail.cameFrom;
  }

  /** Stand where the service has the author; `before` places the spark if the sky lacks that star. */
  private standAt(at: ServiceTrail, before: memory.Before): void {
    this.moves.settled();
    this.standing.value = at.standingAt;
    this.came.value = at.cameFrom;
    this.view.value = null;
    this.waysView.clear();
    const shown = memory.returnTo(at.standingAt, before, this.store, this.spark, this.framing);
    if (shown !== null) void this.look(shown);
    else if (at.standingAt !== null) void this.restore(at.standingAt, false);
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
    await this.moves.write(() => backMove(this.backHost, move, on));
  }

  /**
   * A click or a pen's tap on `id` (`null` — on empty sky): a click flies, the pen names first and flies on its
   * second tap. A finger is `fingers.ts`'s (§175); the controls send it there.
   */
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

  /** Stand at knowledge `id`, which the sky does not show, once the service has told about it. */
  private async restore(id: KnowledgeId, entering = true): Promise<void> {
    const result = await this.api.knowledge(id);
    // The author has moved meanwhile, or the knowledge is not to be had: the sky stays as it is.
    const stands = entering ? !this.moves.made && this.standing.value === null : this.standing.value === id;
    if (!result.ok || !stands || this.spark.flying) return;
    const star = memory.placeRestored(result.value, this.store, this.spark, this.framing);
    if (star === undefined) return;
    this.standing.value = star.id;
    this.show(result.value);
  }

  /** A star for `basics` beside `near`, the current star, the spark or the camera (`placeBeside`). */
  private placeNear(basics: KnownStar, near: KnowledgeId | null = null): Star | undefined {
    return memory.placeBeside([near, this.standing.value], basics, this.store, this.spark, this.camera);
  }

  /** Leave the current star for `star`: the spark, the camera, the thread behind. Whether a new thread was drawn. */
  private travel(star: Star, family: LinkFamily | null, seconds?: number): boolean {
    const fromId = this.standing.value;
    const from = fromId === null ? undefined : this.store.get(fromId);
    const cut = this.spark.start(from?.position ?? this.camera.lookingAt(), star.position, star.id, seconds);
    // A flight cut short by another still arrived: the visit is written.
    if (cut !== null) this.store.kindle(cut);
    this.standing.value = star.id;
    this.came.value = fromId;
    this.view.value = null;
    this.problem.value = null;
    const threaded = this.marks.pass(fromId, star, family);
    this.waysView.clear();
    this.framing.star(star.position, seconds);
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
