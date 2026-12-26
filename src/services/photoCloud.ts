import {computeScaledDimensions} from './libraryStorage';
import {isPhotoDescription, MAX_CANDIDATES, MAX_EDGE, readPhotoMatches, validSearchBody} from './photoDescriptions';
import {selectFromLibrary, type PhotoSelection} from './photoSelection';

const endpoint = 'https://picfinder-gfiq.onrender.com/v1/photos/';
export class PhotoError extends Error {
  constructor(message: string, readonly unauthorized = false) { super(message); }
}

async function post(route: 'session' | 'describe' | 'match', body: object, code: string, signal: AbortSignal) {
  if (!code || signal.aborted) throw new DOMException('Avbruten', 'AbortError');
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener('abort', stop, {once: true});
  const timer = setTimeout(stop, 140000);
  try {
    const response = await fetch(endpoint + route, {
      method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      signal: controller.signal, cache: 'no-store',
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + code},
      body: JSON.stringify(body),
    });
    const data: unknown = await response.json().catch(() => null);
    if (response.status === 401) throw new PhotoError('Kontrollera din åtkomstkod till PicFinder.', true);
    if (response.status === 402) throw new PhotoError('Dagens fria AI-sökningar är slut. Du kan fortsätta söka lokalt.');
    if (response.status === 429) throw new PhotoError((data as {code?: string})?.code === 'OPENAI_QUOTA'
      ? 'Serverns API-krediter är slut. Välj lokal sökning.' : 'För många försök. Vänta en stund.');
    if (!response.ok || data === null) throw new PhotoError('AI-tjänsten svarade inte som väntat. Försök igen senare.');
    return data;
  } catch (error) {
    if (error instanceof PhotoError || signal.aborted) throw error;
    throw new PhotoError(controller.signal.aborted
      ? 'AI-tjänsten tog för lång tid. Du kan försöka igen.'
      : 'Kunde inte nå PicFinder. Kontrollera anslutningen eller sök lokalt.');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

export async function connectPhotos(code: string, signal: AbortSignal) {
  if (!code.trim() || /^(sk[-_]|pk_|rk_|whsec_|Bearer |OPENAI_)/i.test(code)) {
    throw new PhotoError('Använd bara PicFinders åtkomstkod. Ange aldrig en API-nyckel.');
  }
  const data = await post('session', {}, code, signal) as {model?: string; effort?: string};
  if (data.model !== 'gpt-6.3-astra' || data.effort !== 'xhigh') throw new PhotoError('Den här versionen kräver GPT-6.3 Astra med xhigh.');
}

// Canvas deliberately strips EXIF/GPS, even for small photos that the library
// retained in their original format. Avoid uploading originals and filenames.
export async function preparePhotoJpeg(source: string) {
  if (!source.startsWith('data:image/')) throw new PhotoError('Bilden är inte sparad på enheten.');
  const image = new Image();
  image.src = source;
  await image.decode();
  const {width, height} = computeScaledDimensions(image.naturalWidth, image.naturalHeight, MAX_EDGE);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new PhotoError('Kunde inte läsa bilden.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  const result = canvas.toDataURL('image/jpeg', 0.94);
  canvas.width = canvas.height = 0;
  if (!result.startsWith('data:image/jpeg;base64,')) throw new PhotoError('Kunde inte förbereda bilden.');
  return result.split(',')[1];
}

export async function requestDescription(id: string, source: string, code: string, signal: AbortSignal) {
  const jpeg = await preparePhotoJpeg(source);
  const result = await post('describe', {image_id: id, jpeg}, code, signal);
  if (!isPhotoDescription(result, id)) throw new PhotoError('Beskrivningen var ofullständig. Bilden kan analyseras igen.');
  return result;
}

async function shortlist(query: string, ids: string[], signal: AbortSignal): Promise<PhotoSelection> {
  if (ids.length <= MAX_CANDIDATES || typeof Worker === 'undefined') return selectFromLibrary(query, ids);
  let worker: Worker;
  try {
    worker = new Worker(new URL('./photoSelection.worker.ts', import.meta.url), {type: 'module'});
  } catch {
    return selectFromLibrary(query, ids);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: () => void = () => {};
  try {
    return await new Promise<PhotoSelection>((resolve, reject) => {
      cancel = () => reject(new DOMException('Avbruten', 'AbortError'));
      timer = setTimeout(() => reject(new Error('Worker timeout')), 30000);
      signal.addEventListener('abort', cancel, {once: true});
      worker.onmessage = ({data}) => {
        if (data) resolve(data);
        else reject(new Error('Index unavailable'));
      };
      worker.onerror = () => reject(new Error('Worker unavailable'));
      worker.postMessage({query, ids});
    });
  } catch (e) {
    if (signal.aborted) throw e;
    // Older Android WebViews may not support module workers.
    return selectFromLibrary(query, ids);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    worker.terminate();
  }
}

export async function requestMatches(query: string, ids: string[], code: string, signal: AbortSignal) {
  const {descriptions, indexed} = await shortlist(query, ids, signal);
  if (signal.aborted) throw new DOMException('Avbruten', 'AbortError');
  if (!descriptions.length) throw new PhotoError('Analysera bilderna först, eller välj lokal sökning.');
  if (!validSearchBody({query, descriptions})) throw new PhotoError('Kontrollera sökfrågan och de sparade beskrivningarna.');
  const raw = await post('match', {query, descriptions}, code, signal);
  try {
    return {
      matches: readPhotoMatches(raw, new Set(descriptions.map(d => d.image_id))),
      candidates: descriptions.length, indexed,
    };
  } catch {
    throw new PhotoError('Söksvaret var ofullständigt. Försök igen.');
  }
}
