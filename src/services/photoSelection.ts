import {readPhotoDescriptions} from './libraryStorage';
import {selectPhotoCandidates} from './photoCandidates';
import type {PhotoDescription} from './photoDescriptions';

export async function selectFromLibrary(query: string, ids: string[]) {
  const index = await readPhotoDescriptions();
  const docs = ids.map(id => index.get(id)).filter((d): d is PhotoDescription => !!d);
  return {indexed: docs.length, descriptions: selectPhotoCandidates(query, docs)};
}
export type PhotoSelection = Awaited<ReturnType<typeof selectFromLibrary>>;
