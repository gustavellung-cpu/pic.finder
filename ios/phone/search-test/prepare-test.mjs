// Instrument a disposable simulator build only. The published JS, models and
// search code are unchanged. Stage the same verified model files before launch.
import {stageModels,download} from '../models.mjs';
import {createHash} from 'node:crypto';
import {cpSync,readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';

const app='ios/App/App';
const dir=join(app,'public');
const safari=process.argv.includes('--safari');
if(safari)cpSync('../../docs',dir,{recursive:true});
const fixtures=join(dir,'test-assets');
mkdirSync(fixtures,{recursive:true});
const mapping=safari?stageModels(fixtures):{};
const sampleURLs=[...readFileSync('../../src/data/samplePhotos.ts','utf8').matchAll(/imageUrl: '(https:\/\/images\.unsplash\.com\/photo-[^']+)'/g)].map(m=>m[1]);
const images=[
  'https://raw.githubusercontent.com/ultralytics/ultralytics/1d69d7478162e5e84aa735a46777c4fbd10978b6/ultralytics/assets/bus.jpg',
  sampleURLs[0],sampleURLs[9],sampleURLs[8],sampleURLs[4].replace('w=800','w=540'),sampleURLs[7].replace('w=800','w=540')
];
for(const [i,url] of images.entries()){
  const data=download(url,join(fixtures,'P'+i+'.jpg'));
  if(data[0]!==255||data[1]!==216||data.length>2000000)throw Error('Invalid public fixture '+i);
  console.log('P'+i,createHash('sha256').update(data).digest('hex'));
}
copyFileSync('search-test/drive.js',join(dir,'drive.js'));
writeFileSync(join(dir,'models.js'),'window.picFinderTestAssets='+JSON.stringify(mapping)+';');
const index=join(dir,'index.html');
const head=`<meta http-equiv="Content-Security-Policy" content="connect-src 'self' capacitor: data: blob:; img-src 'self' capacitor: pf-photo: data: blob:; object-src 'none'; frame-src 'none'">
<script src="./models.js"></script><script src="./drive.js"></script>`;
writeFileSync(index,readFileSync(index,'utf8').replace('</head>',head+'</head>'));
if(safari){
  // The simulator and runner share loopback. Keep the report inside the job.
  const path=join(dir,'models.js');
  const observer=readFileSync('search-test/loopback.js','utf8');
  writeFileSync(path,readFileSync(path,'utf8')+observer);
  process.exit(0);
}
// This version of Capacitor owns its UIWindow on SceneDelegate, not AppDelegate.
const delegate=join(app,'SceneDelegate.swift');
const source=readFileSync(delegate,'utf8');
const hook='window?.makeKeyAndVisible()';
if(!source.includes(hook)||source.includes('observeTest()'))throw Error('Missing or duplicate scene hook');
const swift=readFileSync('search-test/observe.swift','utf8');
writeFileSync(delegate,source.replace('= PicFinderController()', '= ProcessInfo.processInfo.arguments.contains(where: { $0 == "--photo-authorization-check" || $0 == "--read-access-status" }) ? UIViewController() : PicFinderController()')
  .replace(hook,hook+'\n        observeTest()')+'\n'+swift);
