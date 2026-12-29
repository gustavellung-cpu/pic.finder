import type {IndexedAsset} from './picfinderEngine';

const themes=[
  ['Personer',['person','människa','man','kvinna','barn']],
  ['Djur',['hund','katt','fågel','häst','ko','får','djur']],
  ['Fordon',['bil','lastbil','buss','cykel','motorcykel','tåg','båt','flygplan']],
  ['Mat & dryck',['mat','pizza','smörgås','glas','kopp','flaska','äpple','banan']],
] as const;

export function smartAlbums(photos:IndexedAsset[]){
  const groups=new Map<string,IndexedAsset[]>(), people=new Map<string,string>();
  for(const a of photos){
    const labels=new Set<string>([a.albumCategory||'Övrigt']);
    if(a.isUserUpload)labels.add('Importerade');
    for(const text of (a.personOrPet||'').split(/[,;]/)){
      const name=text.normalize('NFC').trim();
      if(!name)continue;
      const key=name.toLocaleLowerCase('sv-SE');
      if(!people.has(key))people.set(key,name);
      labels.add('Namn · '+people.get(key));
    }
    const names=new Set((a.analysis?.objects||[]).map(o=>o.name.toLocaleLowerCase('sv-SE')));
    for(const [label,words] of themes)if(words.some(w=>names.has(w)))labels.add(label);
    const headcount=a.describedPeople?.total??a.analysis?.objects?.reduce((sum,o)=>
      sum+(o.name==='person'?(o.count??1):0),0)??0;
    if(headcount>=3)labels.add('Gruppbilder');
    if(a.analysis?.objects?.some(o=>o.name==='person' && o.attributes?.includes('delvis')))labels.add('Personer vid bildkanten');
    for(const label of labels){
      if(!groups.has(label))groups.set(label,[]);
      groups.get(label)!.push(a);
    }
  }
  return groups;
}

// Only matching original-file hashes qualify. Never preselect favourites,
// named photos, or the last copy, even when several albums contain the file.
export function duplicateSets(photos:IndexedAsset[]){
  const groups=new Map<string,IndexedAsset[]>();
  for(const photo of photos){
    const key=photo.duplicateGroup;
    if(!photo.isUserUpload||!key||!/^sha256-[a-f0-9]{64}$/.test(key))continue;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(photo);
  }
  const priority=(a:IndexedAsset)=>Number(!!a.isFavorite)*2+Number(!!a.personOrPet);
  return Array.from(groups.values()).filter(g=>g.length>1).map(g=>g.sort((a,b)=>priority(b)-priority(a)));
}
