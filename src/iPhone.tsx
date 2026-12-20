import {useEffect,useRef} from 'react';
import {Share,SquarePlus,X} from 'lucide-react';
import './iphone.css';

const apple=/iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
export const glass=apple||!/Android/i.test(navigator.userAgent);
export const offerInstall=apple && location.protocol==='https:' &&
  !(navigator as Navigator & {standalone?:boolean}).standalone &&
  !matchMedia('(display-mode:standalone)').matches;

export function SaveToHome({close}:{close:()=>void}){
  const box=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=box.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog className="pf-home" ref={box} onCancel={close} aria-labelledby="home-title"
    onClick={e=>{if(e.target===box.current)close()}}>
    <section>
      <button className="pf-round" aria-label="Stäng guiden" onClick={close}><X size={20}/></button>
      <img src="./apple-touch-icon.png" alt="" width="68"/>
      <h2 id="home-title">PicFinder på hemskärmen</h2>
      <p>Öppna länken i Safari på din iPhone.</p>
      <ol>
        <li><Share/>Tryck på Dela. Du kan behöva öppna menyn med tre punkter först.</li>
        <li><SquarePlus/>Välj Lägg till på hemskärmen.</li>
        <li><img width="23" alt="" src="./stars.svg"/>Aktivera Öppna som webbapp om valet visas och tryck på Lägg till.</li>
      </ol>
      <p>Öppna sedan PicFinder från ikonen innan du väljer bilder. Safari och webbappen kan ha separata bibliotek.</p>
      <button className="pf-add" onClick={close}>Klar</button>
    </section>
  </dialog>
}
