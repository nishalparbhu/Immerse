import { searchCandidates, type searchItem } from './search-query';

type Item = ReturnType<typeof searchItem>;
const entries = new Map<number, Item>();
let inventory: Item[] = [];
self.onmessage = ({ data }) => {
  if (data.inventory) {
    for (const id of data.removed) entries.delete(id);
    for (const [id, item] of data.added) entries.set(id, item);
    inventory = data.inventory.map((id: number) => entries.get(id)!);
    return;
  }
  const { id, term, verified, now } = data;
  self.postMessage({ id, ...searchCandidates(inventory, term, verified, now) });
};
