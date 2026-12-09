// The journey (tasks T18, T19; use cases 3, 4, 8, 9): the sky on entry, flights and «Назад». A flight
// happens on the screen at once — the spark runs, the camera follows, the star kindles on arrival — and
// is written to the trail meanwhile; if the writing fails, the flight stays and a notice says so
// (spec F001, clarification 10). «Назад» returns to the previous star; with nothing behind, the camera
// draws back: star → constellation → sky. Writes to the trail go one at a time, in the order made:
// the service keeps the trail as a stack in its session, and two writes at once could lose one.

import { computed, signal, type ReadonlySignal } from '@preact/signals-core';
import type { CameraRig, MutableVec, Orbit } from './camera';
import { Hint } from './hint';
import type { PointerKind } from './input';
import { skyBatch } from './layout';
import type {
  ConstellationInfo,
  KnowledgeBasics,
  KnowledgeId,
  KnowledgeView,
  KnownStar,
  LargeArea,
  LinkFamily,
  QuestionId,
  SkySnapshot,
} from './model';
import type { AtlasApi, Haptics } from './ports';
import { drawnBack, nameOnSky, placedNear, positionsOf, putWays } from './placing';
import { Spark } from './spark';
import type { Star, StarStore } from './stars';
import { TrailMarks } from './trailMarks';
import type { Vec3 } from './vec';
import { constellationOrbit, levelAt, skyOrbit, starOrbit, type Level } from './views';
import { familyTo, nextOnRoute, waysShown, type WaysMode, type WaysShown } from './ways';

const SKY_BATCH = 'sky';
const WAYS_BATCH = 'ways';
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
  private readonly waysMode = signal<WaysMode>('explorer');
  private readonly page = signal(0);
  private readonly cardOf = signal<KnowledgeId | null>(null);
  private readonly levelNow = signal<Level>('sky');
  private readonly spark = new Spark();
  private readonly marks: TrailMarks;
  private readonly hint: Hint;
  private writing: Promise<unknown> = Promise.resolve();
  /** Moves the author made (flights and «Назад»), counted when made: a late answer to an older one is dropped. */
  private moves = 0;
  /** The distance the camera was last sent to, and at what level: a wide constellation is not the sky. */
  private aim: { level: Level; distance: number } = { level: 'sky', distance: 0 };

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
  readonly mode: ReadonlySignal<WaysMode> = this.waysMode;
  /** The star whose card the author asked to open. */
  readonly card: ReadonlySignal<KnowledgeId | null> = this.cardOf;
  /** At which of the three distances the camera is, as it was sent: a wide constellation is not the sky. */
  readonly level: ReadonlySignal<Level> = this.levelNow;

  /** The name of the current star: the service's while it has answered, else the sky's. */
  readonly standingName: ReadonlySignal<string> = computed(() => {
    return this.view.value?.star.name ?? nameOnSky(this.store, this.standing.value);
  });

  readonly ways: ReadonlySignal<WaysShown | null> = computed(() => {
    const view = this.view.value;
    return view === null ? null : waysShown(view, this.waysMode.value, this.page.value);
  });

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
      this.frame('star', this.starView(standing.position));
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
    const aspect = this.camera.aspect;
    if (last === undefined) this.frame('sky', skyOrbit([], aspect));
    else this.frame('constellation', constellationOrbit(positionsOf(this.store, last.steps), aspect));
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
    this.frame('constellation', constellationOrbit(positions, this.camera.aspect));
  }

  /** The screen changed shape: the view of the star, if the hand has not moved it nearer or farther, is framed anew. */
  fit(aspect: number): void {
    if (Math.abs(aspect - this.camera.aspect) < 0.01) return;
    this.camera.aspect = aspect;
    const at = this.standing.value;
    const star = at === null ? undefined : this.store.get(at);
    if (this.aim.level === 'star' && star !== undefined && this.aimed())
      this.frame('star', this.starView(star.position));
  }

  /**
   * Fly to the star of `id` (use cases 4, 8) and write the flight to the trail. A knowledge the sky does
   * not show (a link of a card, an area) is placed beside the current star from what `known` tells.
   */
  async flyTo(id: KnowledgeId, known?: KnownStar): Promise<void> {
    const star = this.store.get(id) ?? this.placeUnknown(known);
    if (star === undefined) return;
    this.hint.name(null, null);
    if (id === this.standing.value) {
      this.frame('star', this.starView(star.position));
      return;
    }
    this.moves += 1;
    const move = this.moves;
    this.travel(star, familyTo(this.view.value, id));
    const result = await this.write(() => this.api.fly(id));
    if (!result.ok) {
      // The flight stays on the screen; the author is told even if they have flown on since.
      this.problem.value = result.error.kind === 'offline' ? 'flight-not-written' : 'flight-refused';
      if (this.standing.value === id) await this.look(id);
      return;
    }
    const { trail, knowledge } = result.value;
    // The trail takes the knowledge landed on even when the author has moved on since.
    const landed = knowledge.star.id === id ? star : this.renameInTrail(star, knowledge);
    // A move made after this one is the author's latest wish (the same star may be asked twice).
    if (this.moves !== move) return;
    if (landed.id !== id) this.standOn(landed, star);
    this.came.value = trail.cameFrom;
    this.show(knowledge);
  }

  /** «Назад» (use case 9): the previous star, or one distance back when there is none. */
  async back(): Promise<void> {
    const going = this.camera.goalDistance;
    // Where the camera was sent tells the level, unless the hand has moved it nearer or farther since.
    const level = this.aimed() ? this.aim.level : levelAt(going, this.camera.aspect);
    if (level !== 'star' || this.standing.value === null) {
      this.drawBack(level);
      return;
    }
    this.moves += 1;
    const move = this.moves;
    await this.write(async () => {
      const result = await this.api.back();
      // A move made after this one is the author's latest wish; the service has it queued behind.
      if (this.moves !== move) return;
      if (!result.ok) {
        if (result.error.code === 'nothing-behind') this.drawBack('star');
        else this.problem.value = 'back-failed';
        return;
      }
      this.arriveBack(result.value.trail.standingAt, result.value.trail.cameFrom, result.value.knowledge);
    });
  }

  /** A click or tap on `id` (`null` — on empty sky). On the phone the first tap names, the second flies. */
  tap(id: KnowledgeId | null, kind: PointerKind): void {
    if (id === null) {
      this.hover(null);
      return;
    }
    if (kind === 'mouse' || this.hint.star.value === id) void this.flyTo(id);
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
    this.waysMode.value = mode;
    this.page.value = 0;
    this.placeWays();
  }

  /** «Другие пути»: the next three. */
  moreWays(): void {
    this.page.value += 1;
    this.placeWays();
  }

  dismissNotice(): void {
    this.problem.value = null;
  }

  /** Advance by `seconds`: the camera, and the spark of a flight; kindle the star on arrival. */
  update(seconds: number): void {
    this.camera.update(seconds);
    this.levelNow.value = this.aimed() ? this.aim.level : levelAt(this.camera.distance, this.camera.aspect);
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
    this.show(view);
  }

  /**
   * The service landed the author on another knowledge than `asked` (it was merged into that one, B001):
   * one flight was written, so the trail passes the knowledge landed on — its star when the sky has it,
   * else a star where `asked` stands. Returns that star.
   */
  private renameInTrail(asked: Star, view: KnowledgeView): Star {
    const landed = this.store.get(view.star.id) ?? { ...asked, ...view.star, visited: true };
    this.marks.rename(asked.id, landed);
    // The author was there, whichever flight is the latest now.
    this.store.kindle(landed.id);
    return this.store.get(landed.id) ?? landed;
  }

  /** Stand at `landed` in place of `asked`; the spark and the camera move on if it stands elsewhere. */
  private standOn(landed: Star, asked: Star): void {
    this.standing.value = landed.id;
    if (landed.position === asked.position) return;
    this.spark.place(landed.position);
    this.store.kindle(landed.id);
    this.frame('star', this.starView(landed.position));
  }

  /** Stand at knowledge `id`, which the sky does not show, once the service has told about it. */
  private async restore(id: KnowledgeId): Promise<void> {
    const result = await this.api.knowledge(id);
    // The author has moved meanwhile, or the knowledge is not to be had: the sky stays as it is.
    if (!result.ok || this.moves > 0 || this.standing.value !== null) return;
    const view = result.value;
    const lone = { constellations: [], stars: [{ ...view.star, visited: true }], standingAt: null };
    this.store.put(RESTORED_BATCH, skyBatch(lone));
    const star = this.store.get(view.star.id);
    if (star === undefined) return;
    this.standing.value = star.id;
    this.spark.place(star.position);
    this.frame('star', this.starView(star.position));
    this.show(view);
  }

  /** A star for `basics` beside the current star, as a way would stand. */
  private placeNear(basics: KnowledgeBasics): Star | undefined {
    const at = this.standing.value;
    return placedNear(at === null ? undefined : this.store.get(at), basics, this.store);
  }

  /** A star for a knowledge the sky lacks; how general it is, nobody has told yet. */
  private placeUnknown(known: KnownStar | undefined): Star | undefined {
    return known === undefined ? undefined : this.placeNear({ ...known, largeArea: null, generality: 0 });
  }

  /** The trail knows where the author came from; the sky shows only where they stand. Failure is no matter. */
  private async learnTrail(at: KnowledgeId): Promise<void> {
    const result = await this.api.trail();
    if (!result.ok || this.moves > 0 || result.value.standingAt !== at) return;
    this.came.value = result.value.cameFrom;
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
    this.view.value = null;
    this.problem.value = null;
    this.marks.pass(fromId, star, family);
    this.store.remove(WAYS_BATCH);
    this.frame('star', this.starView(star.position));
  }

  private starView(position: Vec3): Orbit {
    return starOrbit(position, this.camera.aspect);
  }

  /** Whether the camera is still going to the distance it was last sent to: the hand has not moved it. */
  private aimed(): boolean {
    return Math.abs(this.camera.goalDistance - this.aim.distance) < 1;
  }

  /** Send the camera to `orbit`, remembering it is a view of `level`. */
  private frame(level: Level, orbit: Orbit): void {
    this.aim = { level, distance: orbit.distance };
    this.levelNow.value = level;
    this.camera.flyTo(orbit);
  }

  private async look(id: KnowledgeId): Promise<void> {
    const result = await this.api.knowledge(id);
    if (result.ok && this.standing.value === id) this.show(result.value);
  }

  private show(view: KnowledgeView): void {
    this.view.value = view;
    this.page.value = 0;
    this.placeWays();
  }

  /** Put the ways now shown around the current star, in place of the ways shown before. */
  private placeWays(): void {
    const view = this.view.value;
    const shown = this.ways.value;
    if (view !== null && shown !== null) putWays(this.store, WAYS_BATCH, view.star, shown.ways);
  }

  private drawBack(level: Level): void {
    const orbit = drawnBack(level, this.standing.value, this.routes.value, this.store, this.camera.aspect);
    this.frame(level === 'star' ? 'constellation' : 'sky', orbit);
  }
}
