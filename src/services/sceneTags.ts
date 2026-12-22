import type {Category} from '@mediapipe/tasks-vision';

// Only add vocabulary for supported ImageNet labels. A scene label cannot
// create a bounding box, decide an object count or place a person at an edge.
const labels:Record<string,string>={
  'alp':'berg fjäll', 'valley':'dal dalgång', 'cliff':'klippa', 'volcano':'vulkan berg',
  'seashore':'strand hav kust', 'sandbar':'sand strand', 'lakeside':'sjö strandkant',
  'promontory':'udde kust', 'coral reef':'korallrev undervatten', 'geyser':'gejser',
  'pier':'brygga vatten', 'dock':'hamn kaj', 'fountain':'fontän', 'water tower':'vattentorn',
  'suspension bridge':'hängbro bro', 'viaduct':'viadukt bro', 'triumphal arch':'triumfbåge',
  'palace':'palats', 'castle':'slott', 'monastery':'kloster', 'church':'kyrka',
  'library':'bibliotek', 'restaurant':'restaurang', 'greenhouse':'växthus',
  'ski':'skidor skidåkning', 'mountain bike':'cykel mountainbike', 'bicycle-built-for-two':'tandemcykel cykel',
  'airliner':'flygplan passagerarflyg', 'sports car':'sportbil bil', 'racer':'racingbil bil',
  'cab':'taxi bil', 'school bus':'skolbuss buss', 'minibus':'minibuss buss',
  'trolleybus':'trådbuss buss', 'pickup':'pickup', 'police van':'polisbil',
  'electric locomotive':'tåg lok', 'steam locomotive':'ånglok tåg', 'passenger car':'tåg tågvagn',
  'speedboat':'motorbåt båt', 'yawl':'segelbåt båt', 'canoe':'kanot', 'lifeboat':'livbåt båt',
  'park bench':'parkbänk bänk', 'traffic light':'trafikljus', 'street sign':'skylt gatuskylt',
  'analog clock':'klocka analog', 'digital clock':'klocka digital', 'wall clock':'väggklocka klocka',
  'umbrella':'paraply', 'backpack':'ryggsäck', 'suit':'kostym', 'sunglasses':'solglasögon',
  'laptop':'bärbar dator', 'notebook':'bärbar dator', 'computer keyboard':'tangentbord',
  'desktop computer':'dator', 'monitor':'bildskärm skärm', 'television':'tv',
  'cellular telephone':'mobiltelefon', 'remote control':'fjärrkontroll', 'mouse':'datormus',
  'espresso':'kaffe espresso', 'coffee mug':'kaffemugg kopp', 'wine bottle':'vinflaska flaska',
  'water bottle':'vattenflaska flaska', 'pizza':'pizza mat', 'hotdog':'varmkorv mat',
  'broccoli':'broccoli grönsak', 'orange':'apelsin frukt', 'banana':'banan frukt',
  'Granny Smith':'äpple frukt', 'pineapple':'ananas frukt', 'strawberry':'jordgubbe bär',
  'bagel':'bröd', 'plate':'tallrik', 'cheeseburger':'hamburgare mat', 'ice cream':'glass',
  'zebra':'zebra djur', 'African elephant':'elefant djur', 'Indian elephant':'elefant djur',
  'giraffe':'giraff djur', 'cheetah':'gepard djur', 'leopard':'leopard djur',
  'American black bear':'björn djur', 'brown bear':'björn djur', 'tiger':'tiger djur',
  'soccer ball':'fotboll boll', 'tennis ball':'tennisboll boll', 'basketball':'basketboll boll',
  'rugby ball':'rugbyboll boll', 'football helmet':'hjälm'
};

export function sceneTags(ranked:Pick<Category,'index'|'score'|'categoryName'>[],objects:string[],candidates:string[]=[]){
  const best=ranked[0];
  const tags=new Set<string>();
  if(!best)return [];
  const label=best.categoryName;
  // A flying disc and a rugby ball are frequently confused in action photos.
  const ambiguousBall=label==='rugby ball' && objects.includes('frisbee') && !objects.includes('boll');
  if(!ambiguousBall && best.score>=.42 && Object.hasOwn(labels,label)){
    for(const word of labels[label].split(' '))tags.add(word);
  }
  if(best.score>=.5 && best.index>=151 && best.index<=268) {
    tags.add('hund');
    if(best.score>=.65)tags.add(label.toLowerCase());
  }
  if(best.score>=.5 && best.index>=281 && best.index<=285)tags.add('katt');
  // Additional hints need agreement with another visual signal.
  if(label==='racket' && best.score>=.60 && objects.includes('person') && objects.includes('boll')){
    tags.add('tennisracket');tags.add('tennis');
  }
  if(objects.includes('person') && candidates.includes('skis') && !candidates.includes('snowboard') &&
     ranked.some(c=>c.categoryName==='ski' && c.score>=.30)){
    tags.add('skidor');tags.add('skidåkning');
  }
  if(objects.includes('dator') && ranked.some(c=>['notebook','laptop'].includes(c.categoryName)&&c.score>=.16)){
    tags.add('bärbar');tags.add('skärm');
  }
  if(objects.includes('bil') && ranked.some(c=>c.categoryName==='sports car' && c.score>=.10))tags.add('sportbil');
  if(objects.includes('smörgås') && ranked.some(c=>['bagel','bakery','French loaf'].includes(c.categoryName)&&c.score>=.18))tags.add('bröd');
  if(tags.has('berg') && ranked.some(c=>c.categoryName==='valley'&&c.score>=.16))tags.add('dalgång');
  return [...tags];
}
