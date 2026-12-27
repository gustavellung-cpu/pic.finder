import {computeLexicalScores, type IndexedAsset} from './picfinderEngine';

// Only lightweight fields arrive here. The worker and its lexical index are
// released after the query, so long captions don't remain in the WebView heap.
const items: IndexedAsset[] = [];
self.onmessage = ({data}: MessageEvent<{photos?: IndexedAsset[]; query?: string}>) => {
  if (data.photos) items.push(...data.photos);
  if (data.query) self.postMessage(computeLexicalScores(data.query, items));
};
