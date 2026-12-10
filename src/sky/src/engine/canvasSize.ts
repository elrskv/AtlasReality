// The size the sky is drawn at. A minimised window leaves the canvas with no size: the frame then keeps the
// size it had, so the camera's aspect does not jump to 1 and back, which re-framed the star the author
// stood at and flew the camera in again (BUG-014).

export function drawnSize(width: number, height: number): { width: number; height: number } | null {
  return width > 0 && height > 0 ? { width, height } : null;
}
