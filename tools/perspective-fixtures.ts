import type {BroadDescription} from '../src/services/photoDescriptions.ts';

// Synthetic descriptions, no real person's photos or OCR. Used by the
// regression suite and benchmark, never shipped with the app.
export function rink(image_id:string, fields:Partial<BroadDescription>={}):BroadDescription {
  return {
    image_id,
    literal_description_sv:'Fyra åkare på isen bredvid en sarg. Två syns bara delvis bakom målet.',
    literal_description_en:'Four skaters beside the boards. Two are partially hidden by the net.',
    everyday_user_phrasings_sv:[
      'När vi var på isen','Den där bilden från ishallen','Skridskor på kvällen',
      'Folk på en isrink','Vi fyra vid målet','Bilden på oss under lamporna',
      'När vi åkte skridskor','Lamporna i hallen','Klubbor på isen','Gruppbilden på rinken',
    ],
    situation_and_story:'Skridskoåkning på en isrink inomhus.',
    mood_atmosphere_and_vibe:'Kallt ljus och fartfylld stämning.',
    people_appearance_and_actions:'4 personer totalt, varav 2 delvis synliga. En har en gul hjälm.',
    objects_colors_and_micro_details:'Is, skridskor, en röd hockeyklubba och ett mål.',
    visible_text_ocr:'HALL 2',
    conceptual_associations_and_synonyms:('ishockey hockey mål puck klubba is isrink skridskor sport vintersport ishall rink ice skates hockeyspelare '+
      'sarg hjälm spelare vinter aktivitet gruppbild vattenflaska grupp lag stadion inomhus belysning utrustning fritid '+
      'skate skater skating sports arena equipment player team helmet goalie net match action movement group').split(' '),
    ...fields,
  };
}

export function neutral(image_id:string, fields:Partial<BroadDescription>={}):BroadDescription {
  return {
    image_id,
    literal_description_sv:'Ett fönster med gardiner i ett vardagsrum. En stol står vid bordet.',
    literal_description_en:'A living room with curtains by the window, a chair and a table.',
    everyday_user_phrasings_sv:[
      'Bilden med gardinerna','Vardagsrummet där hemma','Det lilla bordet vid stolen',
      'Inomhus nära fönstret','När solen lyste in','Den ljusa lägenheten',
      'Stolen i hörnet','Ett rum utan människor','Fönstret med gardiner','Min läshörna',
    ],
    situation_and_story:'Ett stilla rum i en bostad.',
    mood_atmosphere_and_vibe:'Lugnt och ljust inomhus.',
    people_appearance_and_actions:'0 personer totalt, varav 0 delvis synliga.',
    objects_colors_and_micro_details:'Bord, gardiner, stol och en grå matta.',
    visible_text_ocr:'',
    conceptual_associations_and_synonyms:('rum bostad möbler sol gardin bord stol matta tyg läshörna lägenhet fönster hem möbel vardagsrum '+
      'trä stolrygg tygmönster golv ljus dagsljus inredning solljus lugn harmonisk stilla hemmet '+
      'room home house flat interior furniture sunny carpet sunlight curtain table chair window fabric floor').split(' '),
    ...fields,
  };
}
