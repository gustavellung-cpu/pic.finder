// Animate the existing layer, then let its owner unmount it. No timers when
// motion is disabled. Guard repeated Back presses while the layer is leaving.
export function leaveLayer(node: HTMLElement | null, dismiss: () => void, photo = false) {
  if (!node?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    dismiss();
    return;
  }
  if (node.dataset.leaving) return;
  node.dataset.leaving = 'true';
  const finish = () => {
    delete node.dataset.leaving;
    dismiss();
  };
  const animation = node.animate([
    {transform: 'translate3d(0,0,0) scale(1)', opacity: 1},
    {transform: photo ? 'translate3d(0,5%,0) scale(.93)' : 'translate3d(0,25%,0)', opacity: 0},
  ], {duration: photo ? 170 : 160, easing:'cubic-bezier(.36,0,.68,.26)', fill:'forwards'});
  animation.finished.then(finish, finish);
}
