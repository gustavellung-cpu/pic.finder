import {useEffect, useRef, useState, type ReactNode} from 'react';
import {ChevronRight, CloudOff, ScanText, Sparkles, StopCircle, X} from 'lucide-react';
import {createLocalLibrary} from './LocalLibrary';
import {useAndroidPhotos, type AndroidPhotos} from './services/useAndroidPhotos';
import {PhotoError} from './services/photoCloud';
import type {PhotoDescription} from './services/photoDescriptions';
import type {IndexedAsset} from './services/picfinderEngine';
import './androidPhotos.css';

function Sheet({title, close, children}: {title: string; close: () => void; children: ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="pf-ai-sheet" aria-label={title} onCancel={e => {e.preventDefault(); close();}}
    onClick={e => {if (e.target === ref.current) close();}}>
    <div>
      <header><img src="./stars.svg" alt=""/><h2>{title}</h2>
        <button className="pf-round" aria-label="Stäng panel" onClick={close}><X size={19}/></button>
      </header>
      {children}
    </div>
  </dialog>;
}

function Access({ai, close}: {ai: AndroidPhotos; close: () => void}) {
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => request.current?.abort(), []);
  return <Sheet title="AI-sökning" close={close}>
    <p className="ai-model">GPT-6.3 Astra · xhigh</p>
    <p>Nya bilder beskrivs automatiskt på svenska och engelska. Beskrivningarna sparas på din telefon.</p>
    <p>PicFinders server skickar en förminskad kopia av varje ny bild till OpenAI. Vid sökning skickas frågan och sparade AI-texter, även läsbar text från bilderna.</p>
    <p>Analys och sökning kan kosta API-krediter. Valet gäller tills du stänger av AI eller startar om appen.</p>
    {ai.active ? <button className="pf-add" onClick={() => {ai.disconnect(); close();}}><CloudOff size={18}/>Byt till lokal sökning</button> :
      <form className="ai-access" onSubmit={async e => {
        e.preventDefault();
        if (request.current) return;
        const code = String(new FormData(e.currentTarget).get('code') || '').trim();
        const controller = new AbortController();
        request.current = controller;
        setBusy(true);
        setError('');
        try {
          await ai.connect(code, controller.signal);
          if (!controller.signal.aborted) close();
        } catch (e) {
          if (!controller.signal.aborted) setError(e instanceof PhotoError ? e.message : 'Kunde inte ansluta.');
        } finally {
          request.current = null;
          if (!controller.signal.aborted) setBusy(false);
        }
      }}>
        <label>Åtkomstkod till PicFinder
          <input required disabled={busy} type="password" name="code" autoComplete="off" maxLength={256}
            placeholder="Ange åtkomstkoden" aria-describedby="code-note"/>
        </label>
        <small id="code-note">Ange aldrig din API-nyckel. Koden sparas bara i minnet.</small>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy || !ai.ready} className="pf-add">{busy ? 'Ansluter…' : 'Aktivera för sessionen'}</button>
        <button type="button" className="ai-stay" onClick={close}>Fortsätt lokalt utan kostnad</button>
      </form>}
  </Sheet>;
}

function Description({doc, close}: {doc: PhotoDescription; close: () => void}) {
  const [english, setEnglish] = useState(false);
  const sections = [
    ['Personer och djur', doc.people_and_subjects],
    ['Föremål och detaljer', doc.objects_and_details],
    ['Plats och tid', doc.setting_and_time],
    ['Kategori och stämning', doc.category_and_mood],
    ['Text i bilden', doc.visible_text_ocr || 'Ingen läsbar text hittades.'],
  ];
  return <Sheet title="AI-beskrivning" close={close}>
    <div className="ai-languages" role="group" aria-label="Språk för beskrivning">
      <button aria-pressed={!english} onClick={() => setEnglish(false)}>Svenska</button>
      <button aria-pressed={english} onClick={() => setEnglish(true)}>English</button>
    </div>
    <p className="ai-intro" lang={english ? 'en' : 'sv'}>{english ? doc.full_description_en : doc.full_description_sv}</p>
    <dl>{sections.map(([title, detail]) => <div key={title}>
      <dt>{title}</dt><dd dir="auto">{detail}</dd>
    </div>)}</dl>
    <h3>Sökord</h3>
    <ul className="ai-words">{doc.search_keywords.map(word => <li key={word}>{word}</li>)}</ul>
    <p className="ai-disclaimer">AI kan misstolka detaljer och text. Kontrollera mot bilden.</p>
  </Sheet>;
}

function useAssistant(items: IndexedAsset[]) {
  const ai = useAndroidPhotos(items);
  const [panel, setPanel] = useState('');
  const doc = ai.index.get(panel);
  const close = () => setPanel('');
  const settings = () => setPanel('access');
  const {active, progress, missing, scope} = ai;
  const done = items.length - missing.length;
  function controls(importing: boolean) {
    return <div className="pf-ai">
      <div className="ai-row">
        <button className="ai-mode" onClick={settings} aria-label="Inställningar för AI-sökning">
          <Sparkles size={16}/>{active ? 'Astra' : 'Aktivera AI-sökning'}<ChevronRight size={15}/>
        </button>
        {progress ? <button className="ai-action" onClick={ai.stopAnalysis}><StopCircle size={17}/>Stoppa</button>
          : active && missing.length > 0 ? <button className="ai-action" disabled={importing || ai.searching}
            onClick={() => void ai.analyze(missing)}><ScanText size={17}/>Analysera {missing.length} {missing.length === 1 ? 'bild' : 'bilder'}</button>
          : done > 0 ? <span>{items.length === 1 ? '1 bild beskriven' : done + ' av ' + items.length + ' beskrivna'}</span> : null}
      </div>
      {progress && <div role="status" className="ai-meter">
        <span>Analyserar och beskriver bild {progress.current} av {progress.total}…</span>
        <progress className="pf-progress" aria-label="AI-beskrivningar" max={progress.total} value={progress.current - 1}/>
      </div>}
      {ai.searching && <div role="status" className="ai-wait"><img src="./stars.svg" alt=""/>Astra jämför dina bilder…</div>}
      {scope && scope.sent < scope.total && <p>AI jämförde {scope.sent} av {scope.total} bilder.{scope.sent < scope.indexed ? ' De mest relevanta valdes ut lokalt.' : ''}{scope.indexed < scope.total ? ' Några saknar beskrivning.' : ''}</p>}
      {ai.error && <div className="ai-error" role="alert">{ai.error}
        <button aria-label="Dölj meddelande" onClick={ai.dismiss}><X size={18}/></button></div>}
    </div>;
  }
  return {...ai, controls, settings, close, panel, inspect: setPanel,
    sheet: panel === 'access' ? <Access ai={ai} close={close}/> : doc ? <Description key={doc.image_id} doc={doc} close={close}/> : null};
}

export type PhotoAssistant = ReturnType<typeof useAssistant>;
export default createLocalLibrary(useAssistant);
