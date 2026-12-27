import {test} from 'node:test';
import assert from 'node:assert/strict';
import {computeLexicalScores, type IndexedAsset} from './picfinderEngine';
import {descriptionBody, selectPhotoCandidates} from './photoCandidates';
import {describedPeople, isDeepDescription, validSearchBody, type DeepDescription} from './photoDescriptions';

function deep(id: string, field: Partial<DeepDescription> = {}): DeepDescription {
  return {
    image_id: id,
    deep_scene_description_sv: 'En person vid ett fönster.',
    deep_scene_description_en: 'A person near a window.',
    foreground_and_background_details: 'Fönster med gardiner.',
    people_and_appearance: '1 person totalt, varav 0 delvis synliga. Personen sitter på en stol.',
    all_visible_text_ocr: '',
    place_weather_and_time: 'Ett ljust rum på dagen.',
    colors_and_visual_style: 'Naturligt ljus.',
    exhaustive_search_terms: Array.from({length: 35}, (_,i) => 'term ' + i),
    ...field,
  };
}

test('deep schema requires the nine named fields and 30 to 50 distinct terms', () => {
  const d = deep('id');
  assert.equal(Object.keys(d).length,9);
  assert.ok(isDeepDescription(d,'id'));
  assert.equal(isDeepDescription(d,'other'),false);
  for (const key of Object.keys(d)) assert.ok(!isDeepDescription({...d,[key]:null}));
  for (const n of [29,30,50,51]) {
    const terms = Array.from({length:n}, (_,i) => 'word ' + i);
    assert.equal(isDeepDescription({...d,exhaustive_search_terms:terms}), n===30 || n===50);
  }
  assert.ok(!isDeepDescription({...d,exhaustive_search_terms:[...d.exhaustive_search_terms, ' TERM   1 ']}));
  assert.ok(!isDeepDescription({...d,originalPath:'file://secret'}));
  assert.ok(!isDeepDescription({...d,all_visible_text_ocr:'x'.repeat(16001)}));
});

test('precise totals, partial people and uncertain groups are kept separate in offline search', () => {
  const asset = (id: string, text: string) => {
    const d = deep(id,{people_and_appearance:text});
    return {localIdentifier:id,descriptionText:descriptionBody(d),describedPeople:describedPeople(d),
      title:'Sommar', creationDate:'2026-03-02',modificationDate:'2026-03-02',imageUrl:'',status:'indexed'} as IndexedAsset;
  };
  const photos = [
    asset('three','3 personer totalt, varav 1 delvis synlig. En syns bakom dörren.'),
    asset('two','2 personer totalt, varav 0 delvis synliga. Tröjtryck 3.'),
    asset('none','0 personer totalt, varav 0 delvis synliga.'),
    asset('one','1 person totalt, varav 1 delvis synlig.'),
  ];
  assert.deepEqual(Object.keys(computeLexicalScores('tre personer',photos)), ['three']);
  assert.deepEqual(Object.keys(computeLexicalScores('två personer',photos)), ['two']);
  assert.deepEqual(Object.keys(computeLexicalScores('delvis synlig person',photos)), ['three','one']);
  assert.deepEqual(Object.keys(computeLexicalScores('2 delvis synliga personer',photos)), []);
  assert.equal(describedPeople(deep('a',{people_and_appearance:'Osäkert antal. Minst två personer.'})),undefined);
  assert.equal(describedPeople(deep('b',{people_and_appearance:'1 person totalt, varav 3 delvis synliga.'})),undefined);
});

test('late candidates with related details beat distractors containing the same words', () => {
  const cases: [string, Partial<DeepDescription>, Partial<DeepDescription>][] = [
    ['person med blå keps i bakgrunden',
      {people_and_appearance:'Person med röd keps. En blå cykel i bakgrunden.'},
      {people_and_appearance:'Person med blå keps i bakgrunden.'}],
    ['kvitto på skridskor',
      {deep_scene_description_sv:'Skridskor på en hylla, kvitto bredvid.',all_visible_text_ocr:'Kaffe 45 kr'},
      {deep_scene_description_sv:'Kvitto från en sportbutik.',all_visible_text_ocr:'HOCKEYSKRIDSKOR 399 KR'}],
    ['kväll vid havet med vänner',
      {place_weather_and_time:'Kväll vid ett bord.',people_and_appearance:'Vänner ser en film om havet.'},
      {deep_scene_description_en:'Evening by the sea with friends.'}],
    ['"TORGET 94"',
      {deep_scene_description_sv:'En marknad vid Torget. Pris 94 kr.'},
      {all_visible_text_ocr:'TORGET\n94 kr'}],
    ['lugn stämning vid havet',
      {deep_scene_description_sv:'Havet i fullt dagsljus.'},
      {colors_and_visual_style:'Serene atmosphere by the ocean.'}],
    ['tre delvis synliga personer',
      {people_and_appearance:'Tre personer framför en delvis dold bil.'},
      {deep_scene_description_en:'Three partially visible people at the edge.'}],
  ];
  for (const [query, negative, positive] of cases) {
    const many = Array.from({length:360}, (_, i) => deep(String(i),negative));
    const selected = selectPhotoCandidates(query,[...many, deep('target',positive)]);
    assert.equal(selected[0].image_id,'target',query);
    assert.ok(validSearchBody({query,descriptions:selected}));
  }
});
