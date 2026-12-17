import type { ImageAnalysis } from '../services/picfinderEngine';

export interface SampleAsset {
  id: string;
  title: string;
  imageUrl: string;
  created: string;
  season: string;
  isFavorite?: boolean;
  personOrPet?: string;
  duplicateGroup?: string;
  albumCategory?: 'Natur' | 'Husdjur' | 'Dokument' | 'Resor' | 'Fika';
  ocrText: string;
  analysis: ImageAnalysis;
}

export const INITIAL_SAMPLE_PHOTOS: SampleAsset[] = [
  {
    id: 'asset-dog-tulip-001',
    title: 'Ljus hund med tulpan i munnen',
    imageUrl: 'https://images.unsplash.com/photo-1552053831-71594a27632d?auto=format&fit=crop&w=800&q=80',
    created: '2026-07-14T19:42:00Z',
    season: 'sommar',
    isFavorite: true,
    personOrPet: 'Hunden Buster',
    duplicateGroup: 'dup-dog-tulip',
    albumCategory: 'Husdjur',
    ocrText: '',
    analysis: {
      suggestedTitle: 'Ljus hund med tulpan i munnen',
      primarySubject: 'ljus golden retriever som sitter med en gulvit tulpan i munnen',
      description:
        'Ett fotografi taget utomhus av en ljus beige golden retriever som sitter mitt i bild på grå stenplattor med småsten i fogarna. Hunden tittar rakt in i kameran och håller en tulpan horisontellt i munnen, med den gröna stjälken åt vänster och den ljusgula blomknoppen åt höger. Bakom hunden löper ett lågt brunt trästaket i kryssformat mönster och mörkgröna barrträd.',
      mediaType: 'foto',
      dominantColors: ['beige', 'grå', 'brun', 'mörkgrön', 'ljusgul'],
      objects: [
        { name: 'hund', count: 1, attributes: ['beige', 'ljusbrun päls', 'sittande', 'golden retriever'], locationInFrame: 'mitten' },
        { name: 'tulpan', count: 1, attributes: ['ljusgul blomma', 'grön stjälk', 'ett blad'], locationInFrame: 'mitten' },
        { name: 'stenplattor', count: 6, attributes: ['grå', 'rektangulära', 'betong eller sten'], locationInFrame: 'förgrund' },
        { name: 'trästaket', count: 1, attributes: ['brunt', 'kryssformat', 'lågt'], locationInFrame: 'bakgrund' },
        { name: 'barrträd', count: 2, attributes: ['mörkgröna', 'höga'], locationInFrame: 'bakgrund' }
      ],
      relations: [
        'hunden sitter på stenplattorna',
        'hunden håller tulpanen i munnen',
        'trästaketet står bakom hunden'
      ],
      scene: ['utomhus', 'trädgård', 'stenläggning'],
      activities: ['hunden sitter stilla', 'hunden håller en blomma i munnen'],
      visibleText: null,
      tags: ['hund', 'golden retriever', 'tulpan', 'blomma', 'husdjur', 'sittande hund', 'utomhus', 'trädgård', 'stenplattor', 'trästaket', 'ljus hund'],
      confidence: {
        overall: 0.95,
        ocrLegible: false,
        uncertainDetails: ['exakt byggnadstyp i bakgrunden på grund av oskärpa']
      }
    }
  },
  {
    id: 'asset-dog-tulip-dup',
    title: 'Ljus hund med tulpan (Dublett / Seriebild)',
    imageUrl: 'https://images.unsplash.com/photo-1552053831-71594a27632d?auto=format&fit=crop&w=790&q=75',
    created: '2026-07-14T19:42:02Z',
    season: 'sommar',
    isFavorite: false,
    personOrPet: 'Hunden Buster',
    duplicateGroup: 'dup-dog-tulip',
    albumCategory: 'Husdjur',
    ocrText: '',
    analysis: {
      suggestedTitle: 'Golden retriever med gul tulpan',
      primarySubject: 'ljus golden retriever med gul tulpan på stenplattor',
      description:
        'Seriebild av samma ljusa golden retriever som sitter på grå stenplattor och håller en ljusgul tulpan med grön stjälk i munnen framför ett brunt trästaket.',
      mediaType: 'foto',
      dominantColors: ['beige', 'grå', 'brun', 'ljusgul'],
      objects: [
        { name: 'hund', count: 1, attributes: ['beige', 'golden retriever', 'sittande'], locationInFrame: 'mitten' },
        { name: 'tulpan', count: 1, attributes: ['ljusgul', 'grön stjälk'], locationInFrame: 'mitten' }
      ],
      relations: ['hunden sitter på stenplattorna med tulpanen i munnen'],
      scene: ['utomhus', 'trädgård', 'stenläggning'],
      activities: ['sitta stilla'],
      visibleText: null,
      tags: ['hund', 'golden retriever', 'tulpan', 'blomma', 'dublett', 'seriebild'],
      confidence: {
        overall: 0.94,
        ocrLegible: false,
        uncertainDetails: []
      }
    }
  },
  {
    id: 'asset-portrait-man-002',
    title: 'Svartvitt porträtt av ung man',
    imageUrl: 'https://images.unsplash.com/photo-1450133064473-71024230f91b?auto=format&fit=crop&w=800&q=80',
    created: '2026-05-18T10:15:00Z',
    season: 'vår',
    isFavorite: false,
    personOrPet: 'Gustav',
    albumCategory: undefined,
    ocrText: '',
    analysis: {
      suggestedTitle: 'Svartvitt porträtt av ung man',
      primarySubject: 'ung man i svart t-shirt mot svart bakgrund',
      description:
        'Ett svartvitt porträttfoto av en ung man med kort hår, iklädd en svart t-shirt med rund halsringning. Han är fotograferad framifrån mot en helt svart bakgrund. Starkt sidoljus belyser högra sidan av ansiktet och halsen sett från betraktaren, medan vänstra sidan ligger i djup skugga.',
      mediaType: 'foto',
      dominantColors: ['svart', 'vit', 'grå'],
      objects: [
        { name: 'man', count: 1, attributes: ['ung', 'kort hår', 'allvarligt ansiktsuttryck'], locationInFrame: 'mitten' },
        { name: 't-shirt', count: 1, attributes: ['svart', 'rundhalsad'], locationInFrame: 'förgrund' }
      ],
      relations: ['mannen bär en svart t-shirt', 'mannen är placerad framför en svart bakgrund'],
      scene: ['svart bakgrund', 'porträtt'],
      activities: ['titta in i kameran'],
      visibleText: null,
      tags: ['porträtt', 'svartvitt', 'man', 'ung man', 't-shirt', 'skugga', 'kontrast', 'sidoljus', 'svart bakgrund'],
      confidence: {
        overall: 0.96,
        ocrLegible: false,
        uncertainDetails: []
      }
    }
  },
  {
    id: 'asset-meeting-table-003',
    title: 'Personer runt ett träbord',
    imageUrl: 'https://images.unsplash.com/photo-1517048676732-d65bc937f952?auto=format&fit=crop&w=800&q=80',
    created: '2026-04-22T14:30:00Z',
    season: 'vår',
    isFavorite: true,
    personOrPet: 'Sofia',
    albumCategory: 'Dokument',
    ocrText: '',
    analysis: {
      suggestedTitle: 'Personer runt ett träbord',
      primarySubject: 'person som skriver på ett gult anteckningsblock vid ett träbord',
      description:
        'Ett fotografi av flera personer som sitter runt ett långt brunt träbord i starkt dagsljus. I förgrunden till vänster sitter en person i svart jacka och håller en penna mot ett gult linjerat anteckningsblock. Längre bort längs bordet sitter personer i blå och grå tröja samt ett vitt spiralbundet block på bordets högra sida.',
      mediaType: 'foto',
      dominantColors: ['brun', 'svart', 'blå', 'beige', 'vit'],
      objects: [
        { name: 'träbord', count: 1, attributes: ['brunt', 'långt'], locationInFrame: 'mitten' },
        { name: 'gult anteckningsblock', count: 1, attributes: ['gul', 'linjerad'], locationInFrame: 'förgrund' },
        { name: 'penna', count: 1, attributes: ['transparent', 'silverfärgad'], locationInFrame: 'förgrund' },
        { name: 'spiralblock', count: 1, attributes: ['vit', 'papper'], locationInFrame: 'mitten' },
        { name: 'personer', count: 4, attributes: ['sittande'], locationInFrame: 'mitten' }
      ],
      relations: [
        'personen i förgrunden håller en penna över det gula anteckningsblocket på träbordet',
        'personerna sitter mittemot varandra längs träbordet'
      ],
      scene: ['möte', 'bordssittning', 'solbelyst miljö'],
      activities: ['skriva anteckningar', 'sitta vid ett bord'],
      visibleText: null,
      tags: ['träbord', 'möte', 'anteckningsblock', 'penna', 'personer', 'händer', 'skriva', 'samtal', 'spiralblock'],
      confidence: {
        overall: 0.88,
        ocrLegible: false,
        uncertainDetails: ['suddig bakgrund bakom personerna']
      }
    }
  },
  {
    id: 'asset-code-laptop-004',
    title: 'Bärbar dator med kodredigerare',
    imageUrl: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=800&q=80',
    created: '2026-09-02T16:05:00Z',
    season: 'höst',
    isFavorite: false,
    personOrPet: 'Gustav',
    albumCategory: 'Dokument',
    ocrText: "var express = require('express');\nvar router = express.Router();\nvar User = require('../models/user');\nrouter.get('/register', ...)\nJavaScript-Authentication-Mongo-Express/routes/index.js",
    analysis: {
      suggestedTitle: 'Bärbar dator med kodredigerare',
      primarySubject: 'silverfärgad bärbar dator med öppen kodredigerare på vitt skrivbord',
      description:
        'Ett fotografi taget inomhus som visar en öppen, silverfärgad och svart bärbar dator på en slät, vit bordsskiva. På datorskärmen visas en mörk kodredigerare med JavaScript- och Express-kod till höger och ett filträd till vänster. Till höger om datorn står en gul mönstrad mugg och bakom den står en grön krukväxt i en silverfärgad kruka.',
      mediaType: 'foto',
      dominantColors: ['vit', 'grå', 'svart', 'silver', 'gul'],
      objects: [
        { name: 'bärbar dator', count: 1, attributes: ['silverfärgad', 'svart ram', 'kod på skärmen'], locationInFrame: 'mitten' },
        { name: 'mugg', count: 1, attributes: ['gul', 'mönstrad'], locationInFrame: 'mitten' },
        { name: 'krukväxt', count: 1, attributes: ['grön', 'silverfärgad kruka'], locationInFrame: 'bakgrund' },
        { name: 'skrivbord', count: 1, attributes: ['vitt', 'slätt'], locationInFrame: 'förgrund' }
      ],
      relations: [
        'Den bärbara datorn står på det vita skrivbordet',
        'Den gula muggen står till höger om den bärbara datorn'
      ],
      scene: ['inomhus', 'arbetsplats', 'skrivbord'],
      activities: ['programmering', 'kodning'],
      visibleText: "var express = require('express'); var router = express.Router(); var User = require('../models/user'); JavaScript-Authentication-Mongo-Express/routes/index.js",
      tags: ['bärbar dator', 'laptop', 'programmering', 'kodning', 'JavaScript', 'kodredigerare', 'skrivbord', 'arbetsplats', 'mugg', 'krukväxt', 'teknik'],
      confidence: {
        overall: 0.92,
        ocrLegible: true,
        uncertainDetails: ['viss liten text längst ned i filträdet är delvis oskarp']
      }
    }
  },
  {
    id: 'asset-breakfast-egg-005',
    title: 'Stekt ägg på brödskiva',
    imageUrl: 'https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=800&q=80',
    created: '2026-06-10T08:30:00Z',
    season: 'sommar',
    isFavorite: true,
    personOrPet: 'Sofia',
    albumCategory: 'Fika',
    ocrText: '',
    analysis: {
      suggestedTitle: 'Stekt ägg på brödskiva',
      primarySubject: 'stekt ägg på brödskiva med grönt pålägg på vit tallrik',
      description:
        'En närbild tagen snett uppifrån på en fyrkantig vit porslinstallrik. På tallriken ligger en brun, grov brödskiva med ett lager grönt, mosat pålägg (avokado). Ovanpå pålägget ligger ett stekt ägg med blank vit äggvita och en rund gul äggula, strött med röda chiliflingor, svartpepparkorn och saltkristaller.',
      mediaType: 'foto',
      dominantColors: ['vit', 'brun', 'gul', 'grön'],
      objects: [
        { name: 'tallrik', count: 1, attributes: ['vit', 'fyrkantig', 'porslin'], locationInFrame: 'mitten' },
        { name: 'brödskiva', count: 1, attributes: ['brun', 'grov'], locationInFrame: 'mitten' },
        { name: 'stekt ägg', count: 1, attributes: ['vit äggvita', 'gul äggula'], locationInFrame: 'mitten' },
        { name: 'grönt pålägg', count: 1, attributes: ['mosad avokado', 'grön'], locationInFrame: 'mitten' },
        { name: 'kryddor', count: 1, attributes: ['chiliflingor', 'svartpeppar', 'salt'], locationInFrame: 'mitten' }
      ],
      relations: [
        'Brödskivan ligger i mitten på den vita fyrkantiga tallriken',
        'Det stekta ägget ligger ovanpå det gröna pålägget på brödskivan'
      ],
      scene: ['närbild', 'mat', 'inomhus'],
      activities: ['frukost', 'matlagning'],
      visibleText: null,
      tags: ['stekt ägg', 'ägg', 'avokado', 'brödskiva', 'smörgås', 'macka', 'vit tallrik', 'frukost', 'mat', 'kryddor', 'närbild'],
      confidence: {
        overall: 0.94,
        ocrLegible: false,
        uncertainDetails: ['exakt innehåll i det gröna mosade pålägget']
      }
    }
  },
  {
    id: 'asset-game-controller-006',
    title: 'Vit spelkontroll ovanför öppen hand',
    imageUrl: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=800&q=80',
    created: '2026-03-05T17:45:00Z',
    season: 'vår',
    isFavorite: false,
    personOrPet: undefined,
    albumCategory: 'Resor',
    ocrText: '',
    analysis: {
      suggestedTitle: 'Vit spelkontroll ovanför öppen hand',
      primarySubject: 'vit spelkontroll svävande ovanför en öppen hand',
      description:
        'En vit spelkontroll med svarta styrspakar, styrkors och pekplatta svävar vertikalt i mitten av bilden framför en slät grå bakgrund. Nedanför kontrollen i förgrunden sträcks en öppen hand med handflatan vänd uppåt och ett svart klockarmband runt handleden.',
      mediaType: 'foto',
      dominantColors: ['grå', 'vit', 'svart', 'hudfärgad'],
      objects: [
        { name: 'spelkontroll', count: 1, attributes: ['vit', 'svart', 'plast', 'vertikalt roterad'], locationInFrame: 'mitten' },
        { name: 'hand', count: 1, attributes: ['öppen', 'handflata uppåt'], locationInFrame: 'förgrund' },
        { name: 'klockarmband', count: 1, attributes: ['svart', 'med spänne'], locationInFrame: 'förgrund' }
      ],
      relations: [
        'spelkontrollen befinner sig i luften rakt ovanför den öppna handen',
        'handen och spelkontrollen är placerade framför en enfärgad grå bakgrund'
      ],
      scene: ['enfärgad bakgrund', 'minimalistisk'],
      activities: ['gaming'],
      visibleText: null,
      tags: ['spelkontroll', 'handkontroll', 'vit', 'hand', 'svävande', 'gaming', 'tv-spel', 'grå bakgrund', 'klockarmband', 'minimalistisk'],
      confidence: {
        overall: 0.92,
        ocrLegible: false,
        uncertainDetails: ['liten text vid knapparna på spelkontrollen är oskarp']
      }
    }
  },
  {
    id: 'asset-hiking-mountains-007',
    title: 'Bergslandskap med dalgång och barrträd',
    imageUrl: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=800&q=80',
    created: '2026-08-20T11:20:00Z',
    season: 'sommar',
    isFavorite: true,
    personOrPet: undefined,
    albumCategory: 'Natur',
    ocrText: '',
    analysis: {
      suggestedTitle: 'Bergslandskap med dalgång och barrträd',
      primarySubject: 'snötäckta berg, bred dalgång och gröna barrträd',
      description:
        'Ett vidsträckt naturlandskap fotograferat utomhus i dagsljus. I förgrunden syns gröna barrträd och buskar på en sluttning. I bildens mitt finns en skogbeklädd ås som sluttar ner mot en bred, ljusgrå dalgång med strimmor av vatten. I bakgrunden reser sig höga, klippiga berg med delvis snötäckta toppar under en blå himmel med vita moln.',
      mediaType: 'foto',
      dominantColors: ['blå', 'grön', 'vit', 'grå'],
      objects: [
        { name: 'barrträd', count: 20, attributes: ['gröna'], locationInFrame: 'förgrund' },
        { name: 'dalgång', count: 1, attributes: ['bred', 'ljusgrå'], locationInFrame: 'mitten' },
        { name: 'berg', count: 4, attributes: ['höga', 'klippiga', 'snötäckta toppar'], locationInFrame: 'bakgrund' },
        { name: 'moln', count: 8, attributes: ['vita', 'ljusgrå'], locationInFrame: 'bakgrund' }
      ],
      relations: [
        'Barrträden står på sluttningen i förgrunden framför dalgången',
        'Dalgången löper mellan de höga bergen i bakgrunden'
      ],
      scene: ['utomhus', 'natur', 'berg', 'skog', 'dal'],
      activities: ['naturupplevelse', 'vandring'],
      visibleText: null,
      tags: ['bergslandskap', 'berg', 'barrträd', 'skog', 'dalgång', 'snö', 'natur', 'himmel', 'moln', 'landskap'],
      confidence: {
        overall: 0.95,
        ocrLegible: false,
        uncertainDetails: ['detaljer i det avlägsna vattendraget i dalgången']
      }
    }
  },
  {
    id: 'asset-black-porsche-008',
    title: 'Svart sportbil på asfaltsväg',
    imageUrl: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=800&q=80',
    created: '2026-10-12T15:10:00Z',
    season: 'höst',
    isFavorite: false,
    personOrPet: undefined,
    albumCategory: 'Resor',
    ocrText: 'PORSCHE CVC-911 COOPER',
    analysis: {
      suggestedTitle: 'Svart sportbil på asfaltsväg',
      primarySubject: 'svart sportbil i rörelse på väg',
      description:
        'Ett fotografi taget snett bakifrån av en blanksvart femdörrars sportbil som kör på en grå asfaltsväg med vita vägmarkeringar. Bilen har uppfälld bakspoiler, lysande röd ljusramp bak, silverfärgade fönsterlister och rullande hjul med tydlig rörelseoskärpa. Längs vägens vänstra sida löper en ljusgrå betongbarriär.',
      mediaType: 'foto',
      dominantColors: ['svart', 'grå', 'ljusgrå', 'vit', 'röd'],
      objects: [
        { name: 'bil', count: 1, attributes: ['svart', 'sportbil', 'blank', 'uppfälld bakspoiler', 'röda bakljus'], locationInFrame: 'mitten' },
        { name: 'asfaltsväg', count: 1, attributes: ['mörkgrå', 'rörelseoskärpa', 'vita vägmarkeringar'], locationInFrame: 'förgrund' },
        { name: 'betongbarriär', count: 1, attributes: ['ljusgrå', 'långsträckt'], locationInFrame: 'bakgrund' },
        { name: 'registreringsskylt', count: 1, attributes: ['vit', 'svart text'], locationInFrame: 'mitten' }
      ],
      relations: [
        'bilen kör på asfaltsvägen',
        'registreringsskylten sitter på bilens bakdel',
        'betongbarriären löper längs vägen bakom bilen'
      ],
      scene: ['utomhus', 'väg', 'mulen himmel'],
      activities: ['bilkörning'],
      visibleText: 'PORSCHE CVC-911 COOPER',
      tags: ['bil', 'sportbil', 'svart bil', 'Porsche', 'bil på väg', 'rörelseoskärpa', 'bakljus', 'spoiler', 'asfalt', 'väg', 'fordon', 'bilkörning'],
      confidence: {
        overall: 0.9,
        ocrLegible: true,
        uncertainDetails: ['modellbeteckningen under PORSCHE-texten är något oskarp']
      }
    }
  },
  {
    id: 'asset-cat-bamboo-009',
    title: 'Svartvit katt bakom bambukant',
    imageUrl: 'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?auto=format&fit=crop&w=800&q=80',
    created: '2026-11-01T13:20:00Z',
    season: 'höst',
    isFavorite: true,
    personOrPet: 'Katten Misse',
    albumCategory: 'Husdjur',
    ocrText: '',
    analysis: {
      suggestedTitle: 'Svartvit katt bakom bambukant',
      primarySubject: 'svartvit katt med gröna ögon som vilar tassarna på en bambukant',
      description:
        'Ett fotografi av en svartvit korthårig katt i mitten av bilden. Katten har svart päls på öronen och ovansidan av huvudet, vit päls i ansiktet, på bröstet och tassarna, gröna ögon, rosa nos och vita morrhår. Den tittar rakt mot kameran och har båda framtassarna vilande över en horisontell, ljusbrun bambustång framför en slät ljusgrön vägg.',
      mediaType: 'foto',
      dominantColors: ['grön', 'vit', 'svart', 'ljusbrun'],
      objects: [
        { name: 'katt', count: 1, attributes: ['svartvit', 'korthårig', 'gröna ögon', 'rosa nos', 'vita morrhår'], locationInFrame: 'mitten' },
        { name: 'bambukant', count: 1, attributes: ['ljusbrun', 'horisontell', 'bambu'], locationInFrame: 'förgrund' },
        { name: 'vägg', count: 1, attributes: ['ljusgrön', 'slät'], locationInFrame: 'bakgrund' }
      ],
      relations: [
        'katten vilar framtassarna på bambukanten',
        'katten befinner sig framför den ljusgröna väggen'
      ],
      scene: ['inomhus', 'porträtt'],
      activities: ['vilar tassarna', 'tittar mot kameran'],
      visibleText: null,
      tags: ['katt', 'husdjur', 'svartvit katt', 'gröna ögon', 'bambu', 'kattporträtt', 'inomhus', 'tassar', 'morrhår', 'grön bakgrund'],
      confidence: {
        overall: 0.96,
        ocrLegible: false,
        uncertainDetails: ['exakt typ av möbel eller korg som bambukanten tillhör syns inte helt']
      }
    }
  }
];
