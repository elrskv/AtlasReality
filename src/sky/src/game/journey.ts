// The journey (tasks T18, T19; use cases 3, 4, 8, 9): the sky on entry, flights and «Назад». A flight
// happens on the screen at once — the spark runs, the camera follows, the star kindles on arrival — and
// is written to the trail meanwhile; if the writing fails, the flight stays and a notice says so
// (spec F001, clarification 10). «Назад» returns to the previous star; with nothing behind, the camera
// draws back: star → constellation → sky. Writes to the trail go one at a time, in the order made:
// the service keeps the trail as a stack in its session, and two writes at once could lose one.

import { computed, signal, type ReadonlySignal } from '@preact/signals-core';
import type { CameraRig, MutableVec } from './camera';
import { remember, returnTo, type Before } from './flightMemory';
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
import { areaOnSky, nameOnSky, placedNear, positionsOf } from './placing';
import { Spark } from './spark';
import { isRefusal } from './result';
import type { Star, StarStore } from './stars';
import { TrailMarks } from './trailMarks';
import type { Vec3 } from './vec';
import type { Level } from './views';
import { Moves } from './moves';
import { WaysView } from './waysView';
import { familyTo, nextOnRoute, type WaysMode, type WaysShown } from './ways';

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
  private writing: Promise<unknown> = Promise.resolve();
  private readonly moves = new Moves();
  /** The trail was read and has nothing behind the current star, and no move was made since. */
  private nothingBehind = false;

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

  /** The name of the current star: the service's while it has answered, else the sky's. */
  readonly standingName: ReadonlySignal<string> = computed(() => {
    return this.view.value?.star.name ?? nameOnSky(this.store, this.standing.value);
  });

  /** The large area of the current star: the service's, else the sky's, so the line does not blink on a flight. */
  readonly standingArea: ReadonlySignal<LargeArea | null> = computed(() => {
    return this.view.value?.largeAreas[0] ?? areaOnSky(this.store, this.standing.value);
  });

  readonly ways: ReadonlySignal<WaysShown | null>;

  readonly nextStep: ReadonlySignal<KnowledgeId | null> = computed(() => {
    const at = this.standing.value;
    return at === null ? null : nextOnRoute(this.routes.value, at, this.came.value);
  });

  constructor(
    private readonly api: AtlasApi,
    private readonly store: StarStore,
    private readonly camera: CameraRig,
    private readonly haptics: Haptics,
  ) {
    this.marks = new TrailMarks(store);
    this.waysView = new WaysView(this.view, store);
    this.mode = this.waysView.mode;
    this.ways = this.waysView.shown;
    this.framing = new Framing(camera);
    this.level = this.framing.level;
    this.hint = new Hint(api);
    this.hinted = this.hint.star;
    this.hintedArea = this.hint.largeArea;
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
    // No trail yet (clarifications 6, 7): the traveller at the first star of the first route, the camera
    // at the last question's constellation, or over the whole sky when there are no questions. The
    // service gives the constellations in the order the questions were asked.
    const first = sky.constellations[0]?.steps[0];
    const start = first === undefined ? undefined : this.store.get(first);
    if (start !== undefined) this.spark.place(start.position);
    const last = sky.constellations.at(-1);
    if (last === undefined) this.framing.sky([]);
    else this.framing.constellation(positionsOf(this.store, last.steps));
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
    const move = this.moves.flight();
    const before = remember(this.standing.value, this.came.value, this.spark, this.framing);
    this.travel(star, familyTo(this.view.value, id));
    const result = await this.write(() => this.api.fly(id));
    if (!result.ok) {
      // The flight stays on the screen; the author is told even if they have flown on since.
      // Only a refusal by the service is final; no answer, a gateway or a failure of the service is not.
      const refused = isRefusal(result.error);
      this.problem.value = refused ? 'flight-refused' : 'flight-not-written';
      if (refused) this.undo(id, before, move, created);
      else if (this.standing.value === id) await this.look(id);
      return;
    }
    const { trail, knowledge } = result.value;
    // The trail takes the knowledge landed on even when the author has moved on since.
    const landed = knowledge.star.id === id ? star : this.marks.renameTo(star, knowledge);
    // A move made after this one is the author's latest wish (the same star may be asked twice).
    if (!this.moves.isLatest(move)) return;
    if (landed.id !== id) this.standOn(landed, star);
    this.came.value = trail.cameFrom;
    this.show(knowledge);
  }

  /**
   * The service refused the flight to `id`: the traveller goes back where it was, and a star made up for
   * the flight leaves the trail — it is no star of the atlas.
   */
  private undo(id: KnowledgeId, before: Before, move: number, created: boolean): void {
    // The author has come to this star again since: it is on the trail by that later move.
    if (!this.moves.standsBy(move) && this.standing.value === id) return;
    if (created) this.marks.forget(id);
    // The author has gone elsewhere since: that stays.
    if (!this.moves.standsBy(move)) return;
    this.moves.undo(id);
    this.standing.value = before.at;
    this.came.value = before.came;
    const at = returnTo(before, this.store, this.spark, this.framing);
    if (at !== null) void this.look(at);
  }

  /** «Назад» (use case 9): the previous star, or one distance back when there is none. */
  async back(): Promise<void> {
    // Where the camera was sent tells the level, unless the hand has moved it nearer or farther since.
    const level = this.framing.heading();
    if (level !== 'star' || this.standing.value === null) {
      this.drawBack(level);
      return;
    }
    const from = this.standing.value;
    const move = this.moves.back();
    await this.write(async () => {
      // The flight to `from` was refused while this waited, and the traveller is back already.
      if (this.moves.takeUndone(from)) return;
      const result = await this.api.back();
      // A flight made after this is the author's latest wish. A later «Назад» goes on from here: it waits
      // behind this one at the service too.
      if (this.moves.flownSince(move)) return;
      if (!result.ok) {
        // The trail was read before and has nothing behind: with no word from the service, that stands.
        const empty = result.error.kind === 'offline' && this.nothingBehind;
        if (result.error.code === 'nothing-behind' || empty) {
          this.came.value = null;
          this.nothingBehind = true;
          this.drawBack('star');
        } else this.problem.value = 'back-failed';
        return;
      }
      const { trail, knowledge } = result.value;
      this.arriveBack(trail.standingAt, trail.cameFrom, knowledge);
      this.moves.stoodBy(move);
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
    this.framing.refresh();
    const arrived = this.spark.update(seconds);
    if (arrived === null) return;
    this.store.kindle(arrived);
    this.haptics.arrive();
  }

  /** Run `call` after every write made before it. */
  private write<T>(call: () => Promise<T>): Promise<T> {
    const turn = this.writing.then(call);
    this.writing = turn.catch(() => undefined);
    return turn;
  }

  /** The service moved the author back to `to`: go there, placing the star if the sky lacks it. */
  private arriveBack(to: KnowledgeId | null, cameFrom: KnowledgeId | null, view: KnowledgeView): void {
    const star = to === null ? undefined : (this.store.get(to) ?? this.placeNear(view.star));
    if (star === undefined) {
      this.drawBack('star');
      return;
    }
    this.travel(star, null);
    this.came.value = cameFrom;
    this.nothingBehind = false;
    this.show(view);
  }

  /** Stand at `landed` in place of `asked`; the spark and the camera move on if it stands elsewhere. */
  private standOn(landed: Star, asked: Star): void {
    this.standing.value = landed.id;
    if (landed.position === asked.position) return;
    this.spark.place(landed.position);
    this.store.kindle(landed.id);
    this.framing.star(landed.position);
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
    this.came.value = result.value.cameFrom;
    this.nothingBehind = result.value.cameFrom === null;
  }

  /** Leave the current star for `star`: the spark, the camera, the thread behind. */
  private travel(star: Star, family: LinkFamily | null): void {
    const fromId = this.standing.value;
    const from = fromId === null ? undefined : this.store.get(fromId);
    const cut = this.spark.start(from?.position ?? this.camera.lookingAt(), star.position, star.id);
    // A flight cut short by another still arrived: the visit is written.
    if (cut !== null) this.store.kindle(cut);
    this.standing.value = star.id;
    this.came.value = fromId;
    this.nothingBehind = false;
    this.moves.left();
    this.view.value = null;
    this.problem.value = null;
    this.marks.pass(fromId, star, family);
    this.waysView.clear();
    this.framing.star(star.position);
  }

  private async look(id: KnowledgeId): Promise<void> {
    const result = await this.api.knowledge(id);
    if (result.ok && this.standing.value === id) this.show(result.value);
  }

  private show(view: KnowledgeView): void {
    this.view.value = view;
    this.waysView.reset();
  }

  private drawBack(level: Level): void {
    this.framing.drawBack(level, this.standing.value, this.routes.value, this.store);
  }
}
