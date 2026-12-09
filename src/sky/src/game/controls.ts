// What each gesture does in the game: turning and moving go to the camera, clicks and taps go to the
// journey through the picker — the engine's answer to «what is under this point».

import type { CameraRig } from './camera';
import type { Controls, PointerKind } from './input';
import type { Journey } from './journey';
import type { KnowledgeId } from './model';

/** The engine's answer to «which star is under this point of the screen». */
export interface Picker {
  pick(x: number, y: number): KnowledgeId | null;
}

export function gameControls(journey: Journey, camera: CameraRig, picker: Picker): Controls {
  // The star the last tap was on: the camera flies after it, so a second tap at the same pixel may
  // already be over another star — the double tap opens the card of the first.
  let tapped: KnowledgeId | null = null;
  return {
    hold: (held) => {
      camera.hold(held);
    },
    rotate: (dx, dy) => {
      camera.rotate(dx, dy);
    },
    pan: (dx, dy) => {
      camera.pan(dx, dy);
    },
    dolly: (amount) => {
      camera.dolly(amount);
    },
    tap: (x: number, y: number, kind: PointerKind) => {
      tapped = picker.pick(x, y);
      journey.tap(tapped, kind);
    },
    doubleTap: (x, y) => {
      const id = tapped ?? picker.pick(x, y);
      if (id !== null) journey.openCard(id);
    },
    hover: (x, y) => {
      journey.hover(picker.pick(x, y));
    },
    openCard: (at) => {
      if (at === null) {
        journey.openCard(null);
        return;
      }
      // A card opens on a star; on empty sky there is nothing to open.
      const id = picker.pick(at.x, at.y);
      if (id !== null) journey.openCard(id);
    },
    back: () => {
      void journey.back();
    },
  };
}
