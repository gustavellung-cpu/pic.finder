import {useEffect, useRef, useState, type ReactNode, type Dispatch, type SetStateAction} from 'react';
import {ChevronRight, CloudOff, Images, Pause, RefreshCw, ScanText, Sparkles, ShieldCheck, X} from 'lucide-react';
import {AuroraPhoto} from './AuroraPhoto';
import {canPickFolder,libraryAction} from './LibraryAccess';
import {leaveLayer} from './panelMotion';
import {PhotoProgress} from './PhotoProgress';
import {createLocalLibrary} from './LocalLibrary';
import {useAndroidPhotos, type AndroidPhotos} from './services/useAndroidPhotos';
import {PhotoError} from './services/photoCloud';
import {summary, type AstraMode, type LegacyDescription} from './services/photoDescriptions';
import {usePhotoSync} from './services/usePhotoSync';
import type {IndexedAsset} from './services/picfinderEngine';
import './androidPhotos.css';
import './androidMidnight.css';

// Only the separate browser build uses this introduction. Android keeps its
// native permission flow and the existing, explicitly authorized AI session.
const browserTest = import.meta.env.MODE === 'phone-test';

function TestInfo({close}: {close: () => void}) {
  return <Sheet title="Testa PicFinder" close={close}>
    <p className="ai-model">Lokal AI · Utan API-kostnad</p>
    <p>Lägg till flera foton eller en bildmapp. Första gången hämtas de lokala modellerna och deras körmiljö, cirka 32 MB. Vänta tills bilderna har analyserats.</p>
    <p>Prova sökförslagen eller skriv vad du letar efter. Du kan också lägga till namn och egna beskrivningar i bilddetaljerna.</p>
    <p>Testbilderna sparas i ett separat bibliotek i den här webbläsaren. De skickas inte till OpenAI. Automatisk synk av kamerarullen kräver en installerad iOS- eller Android-app.</p>
    <button className="pf-add" onClick={close}>Tillbaka till biblioteket</button>
  </Sheet>;
}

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
  const [mode, choose] = useState<AstraMode>(ai.mode);
  useEffect(() => () => request.current?.abort(), []);
  return <Sheet title="AI-sökning" close={close}>
    <p className="ai-model">GPT-6.3 Astra · {mode === 'persistent' ? 'Persistent' : 'xhigh'}</p>
    {!ai.active && <div className="ai-languages" role="group" aria-label="Analysläge">
      <button aria-pressed={mode === 'persistent'} onClick={() => choose('persistent')}>Persistent</button>
      <button aria-pressed={mode === 'xhigh'} onClick={() => choose('xhigh')}>xhigh</button>
    </div>}
    <p>Bilder du väljer manuellt under sessionen skickas automatiskt till OpenAI via PicFinder. Synkade bilder kräver ett separat val.</p>
    <p>OpenAI får en bildkopia utan kameradata. Vid sökning skickas frågan och utvalda beskrivningar inklusive läsbar text. OpenAI lagrar jobben tillfälligt. Svaren sparas på telefonen.</p>
    <p>Analys och sökning kostar API-krediter. {mode === 'persistent' ? 'Persistent kan arbeta i upp till 24 timmar per jobb.' : 'xhigh använder en fast analysnivå.'}</p>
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
          await ai.connect(code, controller.signal, mode);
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

function Description({doc, close}: {doc: LegacyDescription; close: () => void}) {
  const [english, setEnglish] = useState(false);
  const sections = [
    ['Personer och djur', doc.people_and_subjects],
    ['Förgrund och bakgrund', doc.objects_and_details],
    ['Plats, väder och tid', doc.setting_and_time],
    ['Färger, stil och stämning', doc.category_and_mood],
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

function useAssistant(items: IndexedAsset[], setItems: Dispatch<SetStateAction<IndexedAsset[]>>, loaded: boolean) {
  const ai = useAndroidPhotos(items);
  const library = usePhotoSync(setItems, loaded);
  const [approved, select] = useState<IndexedAsset[]>([]);
  const [panel, setPanel] = useState('');
  const doc = ai.index.get(panel);
  const close = () => leaveLayer(document.querySelector('.pf-android .pf-ai-sheet[open]'), () => {
    setPanel(''); select([]);
  });
  const settings = () => setPanel('access');
  const {active, progress, missing, scope} = ai;
  const done = items.length - missing.length;
  const synced = library.cursor?.phase === 'complete';
  const canResume = library.cursor?.phase === 'paused' && library.access !== 'denied';
  const allow = () => library.available ? void library.authorize() : setPanel('library');
  const libraryControls = (pick: () => void, folder: () => void) =>
    <Sheet title="Bildbibliotek" close={close}>
      <p className="ai-model">{!library.available ? 'Välj bilder i webbläsaren' :
        library.access === 'full' ? 'Alla bilder är tillåtna' : library.access === 'partial' ? 'Bara valda bilder är tillåtna' : 'Ingen åtkomst till galleriet'}</p>
      <p>{library.available ? 'PicFinder sparar lokala kopior på telefonen. Nya bilder synkas när du öppnar appen. Du kan ändra åtkomst i Android. Sparade kopior finns kvar tills du tar bort dem.' :
        'Välj flera bilder eller en mapp för att importera lokala kopior. Webbläsaren kan inte läsa hela kamerarullen automatiskt.'}</p>
      <p>{browserTest ? 'Webbtestet analyserar bilderna lokalt och använder inga API-krediter.' : 'Synkningen är gratis. Du väljer separat om du vill skicka synkade bilder till OpenAI.'}</p>
      {library.available && <>
        {library.access !== 'denied' && <button className="pf-add" disabled={library.busy} onClick={() => {
          close(); void library.refresh();
        }}><RefreshCw size={18}/>Synka nya bilder</button>}
        {library.access !== 'full' && <button className="pf-add" disabled={library.busy} onClick={() => {close(); allow();}}>
          <Images size={18}/>Tillåt alla bilder</button>}
        <button className="ai-stay" onClick={() => {close(); void library.settings();}}>Öppna Androids behörigheter</button>
      </>}
      <button className="ai-stay" onClick={() => {close(); pick();}}>Välj enskilda bilder</button>
      {!library.available && <button className="ai-stay" onClick={folder}>Välj en mapp</button>}
    </Sheet>;
  function primary() {
    if (library.busy || canResume) return null;
    return <><button className="pf-add pf-all-photos" disabled={!loaded}
      onClick={library.access === 'full' ? () => void library.refresh() : allow}>
      <Images size={20}/>{library.access === 'full' ? 'Synka nya bilder' : 'Tillåt alla bilder'}</button>
      <p className="pf-local-hint"><ShieldCheck size={15}/>{library.available ? 'Lokal lagring · Molnanalys är valfri' : 'Välj flera bilder eller en mapp'}</p></>;
  }
  function headerStatus(local: boolean) {
    const state = ai.searching ? 'Söker' : progress ? (ai.paused ? 'Pausar' : 'Analyserar') :
      library.busy ? 'Synkar' : local ? 'Indexerar' : active ? 'Astra' : 'Lokal AI';
    const busy = !!(ai.searching || progress || library.busy || local);
    return <button className="ai-mode pf-presence" aria-label="Inställningar för AI-sökning" onClick={settings}
      data-live={busy} data-cloud={active} title={active ? 'Astra · ' + ai.mode : 'Sökning på enheten'}>
      <i aria-hidden="true"/><span aria-live="polite">{state}</span>
    </button>;
  }
  function welcome(pick: () => void, locked: boolean, openLibrary: () => void) {
    return <section className="pf-welcome" aria-labelledby="pf-start-title">
      <AuroraPhoto/>
      <div className="pf-welcome-copy">
        <h1 id="pf-start-title">Hitta dina <em>ögonblick</em></h1>
        <p>{active ? 'Du godkänner molnanalys efter synk. Bilder du väljer manuellt skickas direkt till Astra.' :
          browserTest ? (canPickFolder ? 'På webben väljer du en hel mapp eller flera bilder. Sök sedan med egna ord.' : 'Välj flera foton samtidigt. Full åtkomst till kamerarullen kräver mobilappen.') :
          'Sök med egna ord efter personer, platser och små detaljer i dina bilder.'}</p>
        {browserTest ? <>
          <button className="pf-add pf-all-photos" disabled={locked} onClick={openLibrary}><Images size={20}/>{libraryAction}</button>
          <button className="pf-pick" disabled={locked} onClick={pick}>Välj enskilda bilder<ChevronRight size={16}/></button>
          <button className="pf-local-hint" onClick={settings}><ShieldCheck size={15}/>Så fungerar testet</button>
        </> : <>
          {primary()}
          <button className="pf-pick" disabled={locked} onClick={pick}>Välj bilder<ChevronRight size={16}/></button>
        </>}
      </div>
    </section>;
  }
  function suggestions() {
    const ideas: string[] = [];
    let inspected = 0;
    for (const doc of ai.index.values()) {
      // Only sample the first screen of descriptions. The index may contain thousands.
      if (++inspected > 24) break;
      const term = summary(doc).search_keywords.find(t => t.trim() && t.length < 28 && !ideas.includes(t));
      if (term) ideas.push(term);
      if (ideas.length >= 5) break;
    }
    return ideas;
  }
  function controls(importing: boolean) {
    return <div className="pf-ai">
      {!!items.length && !synced && !library.busy && !canResume && library.available &&
        <button className="pf-connect pf-all-photos" disabled={!loaded || importing}
          onClick={library.access === 'full' ? () => void library.refresh() : allow}>
          <Images size={18}/>{library.access === 'full' ? 'Synka nya bilder' : 'Tillåt alla bilder'}<ChevronRight size={16}/>
        </button>}
      {library.busy && <div className="ai-meter ai-scan" role="status">
        <div className="ai-row"><span>{library.cursor?.total ? 'Synkar ' + library.cursor.scanned + ' av ' + library.cursor.total : 'Läser bildbiblioteket…'}</span>
          <button onClick={library.pause}><Pause size={15}/>Pausa synk</button></div>
        <PhotoProgress label="Synkar bibliotek" max={library.cursor?.total || 1} value={library.cursor?.scanned || 0}/>
      </div>}
      {canResume && !library.busy && <button className="ai-action" onClick={() => void library.resume()}>Fortsätt synka · {library.cursor?.scanned} av {library.cursor?.total}</button>}
      {library.error && <p role="alert">{library.error} <button className="ai-mode" onClick={() => setPanel('library')}>Bildåtkomst</button></p>}
      {!library.busy && synced && !!library.cursor?.failed && <p>{library.cursor.failed} bilder gick inte att läsa. Synka igen för att försöka på nytt.</p>}
      {library.access === 'partial' && !library.busy && <button className="ai-mode" onClick={() => setPanel('library')}>Bara valda bilder · Ändra åtkomst</button>}
      <div className="ai-row">
        {items.length > 0 && !active && !browserTest && <button className="pf-cloud-choice" onClick={settings}>
          <Sparkles size={16}/>Aktivera AI-sökning<ChevronRight size={14}/>
        </button>}
        {progress ? <button className="ai-action" disabled={ai.paused} onClick={ai.stopAnalysis}><Pause size={17}/>{ai.paused ? 'Pausar…' : 'Pausa'}</button>
          : active && missing.length > 0 ? <button className="ai-action" disabled={importing}
            onClick={() => {select(missing); setPanel('analyze');}}><ScanText size={17}/>{ai.paused || ai.waiting ? 'Återuppta' : 'Analysera'} {missing.length} {missing.length === 1 ? 'bild' : 'bilder'}</button>
          : done > 0 ? <span>{items.length === 1 ? '1 bild beskriven' : done + ' av ' + items.length + ' beskrivna'}</span> : null}
        {!!items.length && synced && !library.busy && <button className="ai-mode" onClick={() => setPanel('library')}><RefreshCw size={15}/>Synka</button>}
      </div>
      {!progress && !!missing.length && (ai.paused || ai.waiting > 0 || ai.review > 0) && <p role="status">AI pausad · {done} av {items.length} klara. {active ? 'Fortsätt när du vill.' : 'Aktivera AI för att fortsätta.'}</p>}
      {progress && <div role="status" className="ai-meter">
        <span>{items.length} {items.length === 1 ? 'bild' : 'bilder'} i biblioteket · {ai.paused ? 'Slutför pågående jobb' : 'AI förstår bild ' + Math.min(done + 1, items.length) + ' av ' + items.length}</span>
        <PhotoProgress label="AI-beskrivningar" max={items.length || 1} value={done}/>
        {done > 0 && <small>{done === 1 ? 'Du kan redan söka i den första bilden.' : 'Du kan redan söka bland ' + done + ' klara bilder.'}</small>}
      </div>}
      {ai.searching && <div role="status" className="ai-wait"><img src="./stars.svg" alt=""/>Astra jämför dina bilder…</div>}
      {scope && scope.sent < scope.total && <p>AI jämförde {scope.sent} av {scope.total} bilder.{scope.sent < scope.indexed ? ' De mest relevanta valdes ut lokalt.' : ''}{scope.indexed < scope.total ? ' Några saknar beskrivning.' : ''}</p>}
      {ai.error && <div className="ai-error" role="alert">{ai.error}
        <button aria-label="Dölj meddelande" onClick={ai.dismiss}><X size={18}/></button></div>}
    </div>;
  }
  return {...ai, controls, settings, close, panel, inspect: setPanel, primary, libraryControls, library, summary, browserTest,
    welcome, headerStatus, suggestions,
    librarySettings: () => setPanel('library'),
    sheet: panel === 'access' ? (browserTest ? <TestInfo close={close}/> : <Access ai={ai} close={close}/>) :
      panel === 'analyze' ? <Sheet title="Analysera bilder" close={close}>
        <p className="ai-model">GPT-6.3 Astra · {ai.mode === 'persistent' ? 'Persistent' : 'xhigh'}</p>
        <p>{approved.length === 1 ? 'En bild saknar beskrivning.' : approved.length + ' bilder saknar beskrivning.'} Upp till {Math.max(0, approved.length - ai.waiting)} bildkopior skickas till OpenAI via PicFinder. Varje analys kostar API-krediter. Ett stort bibliotek kan bli dyrt.</p>
        {!!ai.waiting && <p>{ai.waiting} påbörjade jobb hämtas med sparade kvitton.</p>}
        {!!ai.review && <p>För {ai.review} bilder saknas ett giltigt svar. Ett nytt försök kan kosta krediter igen.</p>}
        <p>Två bilder bearbetas i taget. Vid paus slutförs redan skickade jobb. Öppna appen igen och aktivera AI för att fortsätta efter en omstart.</p>
        <button className="pf-add" disabled={!active || !approved.length} onClick={() => {close(); void ai.analyze(approved, true);}}>Starta analys</button>
        <button className="ai-stay" onClick={close}>Avbryt</button>
      </Sheet> : doc ? <Description key={doc.image_id} doc={summary(doc)} close={close}/> : null};
}

export type PhotoAssistant = ReturnType<typeof useAssistant>;
export default createLocalLibrary(useAssistant);
