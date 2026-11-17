import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';
import { loadHeapDump } from './heapAfterMoves.js';

/**
 * A heap on the Crystal Core fixture's first prompt of the slow party (the free memory and menu most heap tests start from), on the Free Will route.
 * @param {ConstructorParameters<typeof VfxHeap>[1]} [options] - more or other heap options (`index`, `menuFrames`, `stalePool`, ...)
 */
export function slowHeap(options = {}) {
  return new VfxHeap(loadHeapDump('crystal_core_L-fire-slow_r1_prompt'), {
    route: 'Free Will',
    party: 'L-fire-slow',
    ...options,
  });
}
