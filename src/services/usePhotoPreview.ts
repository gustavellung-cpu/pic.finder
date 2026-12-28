import {useEffect, useMemo, useRef, useState} from 'react';
import {computeLexicalScores, type IndexedAsset} from './picfinderEngine';

type Results = {query: string; scores: Record<string, number>};
export function usePhotoPreview(query: string, photos: IndexedAsset[], android: boolean) {
  const large = android && photos.length > 160;
  const [results, setResults] = useState<Results>();
  const latest = useRef(photos);
  latest.current = photos;
  const instant = useMemo(() => query && !large ? computeLexicalScores(query, photos) : null, [large, query, photos]);

  useEffect(() => {
    if (!large || !query) { setResults(undefined); return; }
    let stopped = false;
    let worker: Worker | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let snapshot: IndexedAsset[] | undefined;
    // Keep an active search responsive while the importer adds more rows.
    function refresh() {
      if (stopped) return;
      if (snapshot === latest.current) { timer = setTimeout(refresh, 450); return; }
      snapshot = latest.current;
      const items = snapshot;
      const publish = (scores: Results['scores']) => {
        worker?.terminate();
        if (stopped) return;
        setResults({query, scores});
        timer = setTimeout(refresh, 450);
      };
      try {
        worker = new Worker(new URL('./localPreview.worker.ts', import.meta.url), {type: 'module'});
        worker.onmessage = ({data}) => publish(data);
        worker.onerror = event => {
          event.preventDefault();
          worker?.terminate();
          clearTimeout(timer);
          if (!stopped) publish(computeLexicalScores(query, items));
        };
        let offset = 0;
        function send() {
          if (stopped) return;
          const part = items.slice(offset, offset + 64).map(a => ({
            ...a, imageUrl: '', thumbnailUrl: undefined, embedding: undefined,
          }));
          offset += part.length;
          worker!.postMessage({photos: part, query: offset >= items.length ? query : undefined});
          if (offset < items.length) timer = setTimeout(send, 0);
        }
        send();
      } catch {
        publish(computeLexicalScores(query, items));
      }
    }
    timer = setTimeout(refresh, 100);
    return () => { stopped = true; clearTimeout(timer); worker?.terminate(); };
  }, [large, query]);
  const pending = !!(large && query && results?.query !== query);
  return {scores: large && query ? (pending ? {} : results!.scores) : instant, pending};
}
