import {computeScaledDimensions} from './libraryStorage';
import {isBroadDescription,isDeepDescription,isSearchIntent,exactKeys,PHOTO_VERSION,MAX_EDGE,MAX_QUERY,
  readPhotoMatches,validSearchBody,type AstraMode,type PhotoDescription} from './photoDescriptions';
import {photoData} from './photoStore';
import type {LibrarySelector} from './photoSelection';
import {consistentMatch} from './perspectiveIndex';

const endpoint = 'https://picfinder-gfiq.onrender.com/v1/photos/';
export class PhotoError extends Error {
  constructor(message: string, readonly unauthorized = false, readonly expired = false, readonly retryable = false) { super(message); }
}

async function post(route: 'session' | 'describe' | 'match' | 'rank' | 'result', body: object, code: string, signal: AbortSignal) {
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
    if(response.status===410&&route==='rank')throw new PhotoError('Sökningen har gått ut. Starta en ny sökning om du vill fortsätta.');
    if (response.status === 410 || response.status === 422) throw new PhotoError('Jobbet gick inte att slutföra eller hämta. En ny analys kan kosta krediter.', false, true);
    if (response.status === 402) throw new PhotoError('Dagens fria AI-sökningar är slut. Du kan fortsätta söka lokalt.');
    if(response.status===429){
      if((data as {code?:string})?.code==='OPENAI_QUOTA')throw new PhotoError('Serverns API-krediter är slut. Välj lokal sökning.');
      throw new PhotoError('För många försök. Vänta en stund.',false,false,true);
    }
    if (!response.ok || data === null) throw new PhotoError('AI-tjänsten svarade inte som väntat. Försök igen senare.',false,false,response.status>=500);
    return data;
  } catch (error) {
    if (error instanceof PhotoError || signal.aborted) throw error;
    throw new PhotoError(controller.signal.aborted
      ? 'AI-tjänsten tog för lång tid. Du kan försöka igen.'
      : 'Kunde inte nå PicFinder. Kontrollera anslutningen eller sök lokalt.',false,false,true);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

export async function connectPhotos(code: string, signal: AbortSignal, mode: AstraMode) {
  if (!code.trim() || /^(sk[-_]|pk_|rk_|whsec_|Bearer |OPENAI_)/i.test(code)) {
    throw new PhotoError('Använd bara PicFinders åtkomstkod. Ange aldrig en API-nyckel.');
  }
  const data = await post('session', {v: PHOTO_VERSION, mode}, code, signal) as {v?: number; model?: string; mode?: string; rank_effort?:string};
  if (data.v !== PHOTO_VERSION || data.rank_effort!=='xhigh' || data.model !== 'gpt-6.3-astra' || data.mode !== mode)
    throw new PhotoError('Servern bekräftade inte valt Astra-läge. Fortsätt lokalt tills servern är uppdaterad.');
}

// Canvas deliberately strips EXIF/GPS, even for small photos that the library
// retained in their original format. Avoid uploading originals and filenames.
export async function preparePhotoJpeg(source: string) {
  source = await photoData(source);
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

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const stop = () => { clearTimeout(timer); reject(new DOMException('Avbruten', 'AbortError')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, ms);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, {once: true});
  });
}
async function finish(data: unknown, code: string, signal: AbortSignal,
  saveTicket?: (ticket: string) => Promise<void>, previous?: string) {
  const deadline=Date.now()+25*3600000;
  let delay=0,interval=previous?0:1600;
  while (data && typeof data === 'object' && 'ticket' in data) {
    const ticket = data.ticket;
    if (typeof ticket !== 'string' || ticket.length > 24000 || !ticket.length) throw new PhotoError('Ogiltigt jobbkvitto.');
    if (ticket !== previous) await saveTicket?.(ticket);
    previous = ticket;
    if(Date.now()>deadline)throw new PhotoError('Jobbet har gått ut.',false,true);
    await wait(interval,signal);
    try{
      data=await post('result',{ticket},code,signal);
      delay=0;
    }catch(error){
      // Polling an existing receipt is safe. Never retry a submission that
      // could already have been accepted and billed.
      if(!(error instanceof PhotoError&&error.retryable)||++delay>4)throw error;
      interval=Math.min(30000,1200*2**delay);
      continue;
    }
    interval = Math.min(15000, Math.max(2000, interval * 1.5));
  }
  return data;
}

export async function requestDescription(id: string, source: string, code: string, signal: AbortSignal,
  mode: AstraMode, saveTicket: (ticket: string) => Promise<void>, ticket?: string, legacyTicket=false) {
  const first = ticket ? {ticket} : await post('describe', {
    v: PHOTO_VERSION, mode, image_id: id, jpeg: await preparePhotoJpeg(source),
  }, code, signal);
  const result = await finish(first, code, signal, saveTicket, ticket);
  if (!isBroadDescription(result,id) && !(legacyTicket && isDeepDescription(result,id))) throw new PhotoError('Beskrivningen var ofullständig. Bilden kan analyseras igen.', false, true);
  return result;
}

export type MatchPhase='intent'|'shortlist'|'rank';

export async function requestMatches(query:string,ids:string[],code:string,signal:AbortSignal,mode:AstraMode,
  docs:Map<string,PhotoDescription>,selector:LibrarySelector,stage:(value:MatchPhase)=>void){
  if(!query.trim()||query.length>MAX_QUERY)throw new PhotoError('Kontrollera sökfrågan.');
  if(!ids.some(id=>docs.has(id)))throw new PhotoError('Analysera bilderna först, eller välj lokal sökning.');
  stage('intent');
  // The guarded initial request contains no image, notes or library data.
  const plan=await finish(await post('match',{v:PHOTO_VERSION,mode,query},code,signal),code,signal);
  if(!exactKeys(plan,['intent','grant'])||!isSearchIntent(plan.intent)||typeof plan.grant!=='string'||
     !/^[a-f0-9-]{36}@[a-zA-Z0-9_-]{43}$/.test(plan.grant))throw new PhotoError('Tolkningen var ofullständig. Fortsätt lokalt.');
  signal.throwIfAborted();
  stage('shortlist');
  const {descriptions,indexed}=await selector.select(query,ids,docs,plan.intent,signal);
  signal.throwIfAborted();
  if(!validSearchBody({query,descriptions},PHOTO_VERSION))throw new PhotoError('Kontrollera sökfrågan och de sparade beskrivningarna.');
  stage('rank');
  const raw=await finish(await post('rank',{v:PHOTO_VERSION,mode,query,descriptions,intent:plan.intent,grant:plan.grant},code,signal),code,signal);
  try{
    const matches=readPhotoMatches(raw,new Set(descriptions.map(d=>d.image_id)));
    return {
      matches:matches.filter(m=>consistentMatch(query,docs.get(m.image_id)!)),
      candidates:descriptions.length,indexed,
    };
  }catch{throw new PhotoError('Söksvaret var ofullständigt. Försök igen.')}
}
