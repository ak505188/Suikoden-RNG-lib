import fs from 'node:fs';
import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';

const FIXTURES = new URL('../fixtures/heap/', import.meta.url);

/**
 * A heap and a party at a recorded first prompt: the arena (`<stem>.bin`) and the sidecar (`<stem>.json`) the recorder wrote, and the party's characters in the Fight menu's slot order (the sidecar's
 * `partyOrder`, "slot:id ...", not the table's order). The heap's index is the draw buffer's at the first confirm: the recorded prompt's plus the odd number of frames the confirm comes after it.
 * @param {string} stem - the recording's name under test/fixtures/heap
 * @param {string} partyTag - the party's table, tables/parties/<partyTag>.json
 * @param {{ heapParty?: string }} [options] - `heapParty`: the party the heap is told of, when it is not the table's (a speed variant)
 * @returns {{ heap: VfxHeap, characters: any[], sidecar: any }}
 */
export function recordedStart(stem, partyTag, { heapParty = partyTag } = {}) {
  const sidecar = JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8'));
  const heap = new VfxHeap(
    {
      arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
      rover: Number(sidecar.rover),
      menuState: Number(sidecar.menuState),
      battleBlocks: [Number(sidecar.battleBlocks[0]), Number(sidecar.battleBlocks[1])],
    },
    { party: heapParty, index: (sidecar.drawIdx + 1) % 2, menuFrames: 19, route: 'Free Will' },
  );
  const table = JSON.parse(
    fs.readFileSync(new URL(`tables/parties/${partyTag}.json`, FIXTURES), 'utf8'),
  );
  const characters = /** @type {string} */ (sidecar.partyOrder)
    .split(' ')
    .map((slot) => Number(slot.split(':')[1]))
    .map((id) => structuredClone(table.find((/** @type {any} */ c) => c.id === id)));
  return { heap, characters, sidecar };
}
