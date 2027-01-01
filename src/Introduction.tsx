import {useState} from 'react';
import {AuroraPhoto} from './AuroraPhoto';

const memories=new URL('./media/memories.webp',import.meta.url).href;

// One decorative triptych. The example photos never enter the library,
// the search worker or the upload queue.
export function Introduction({cloud,web,iphone,folders}:{cloud:boolean;web:boolean;iphone:boolean;folders:boolean}){
  const [unavailable,setUnavailable]=useState(false);
  return <section className="pf-introduction" aria-labelledby="pf-start-title">
    <div className="pf-memories" aria-hidden="true">
      {unavailable?<AuroraPhoto/>:<>
        {['north','dog','friends'].map(panel=>
          <div className={'pf-moment pf-moment-'+panel} key={panel}>
            <img src={memories} alt="" draggable={false} onError={()=>setUnavailable(true)}/>
          </div>)}
        <span className="pf-glint pf-glint-left"/>
        <span className="pf-glint pf-glint-right"/>
        <span className="pf-photo-seal"><img src="./stars.svg" alt=""/></span>
      </>}
    </div>
    <h1 id="pf-start-title">Hitta dina <em>ögonblick</em></h1>
    <p>{cloud?'Bilder du väljer manuellt skickas till Astra. Efter synk väljer du separat om de ska skickas.':
       iphone?'Ge tillgång till alla bilder för att söka i hela kamerarullen med egna ord.':
       web?(folders?'Välj en bildmapp eller flera foton och sök med dina egna ord.':'Lägg till flera foton och sök med dina egna ord.'):
       'Beskriv det du minns och sök i hela bildbiblioteket på din telefon.'}</p>
  </section>;
}
