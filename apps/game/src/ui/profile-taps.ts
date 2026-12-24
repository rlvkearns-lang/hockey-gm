/** A touch browser can snap a tap beside a name onto its link, even adjusting the click
 * coordinates. Use the original finger position to keep taps on the surrounding card.
 * Wait for a click so scrolling, dragging and holding a card remain native. */
export function keepCardTaps(root: HTMLElement, cardSelector: string, nameSelector: string): void {
  let pressed: HTMLElement | null = null;
  root.addEventListener('pointerdown', (event) => {
    pressed = null;
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    if (hit && !hit.closest(nameSelector)) pressed = hit.closest<HTMLElement>(cardSelector);
  }, true);
  root.addEventListener('pointercancel', () => { pressed = null; }, true);
  root.addEventListener('click', (event) => {
    const card = pressed;
    pressed = null;
    if (!card || !event.detail || !(event.target instanceof Element)) return;
    if (!event.target.closest(nameSelector) || event.target.closest(cardSelector) !== card) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    card.click();
  }, true);
}
