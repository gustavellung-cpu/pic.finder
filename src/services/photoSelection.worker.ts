import {selectFromLibrary} from './photoSelection';

// Only the query and scoped IDs cross into the worker. It reads IndexedDB
// directly and returns a bounded shortlist, never the whole library.
self.onmessage = async ({data}: MessageEvent<{query: string; ids: string[]}>) => {
  try { self.postMessage(await selectFromLibrary(data.query, data.ids)); }
  catch { self.postMessage(null); }
};
