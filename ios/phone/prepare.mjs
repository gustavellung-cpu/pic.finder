import {cpSync,copyFileSync,readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
mkdirSync('www',{recursive:true});
cpSync('../../docs','www',{recursive:true,filter:path=>!path.endsWith('.nojekyll')&&!path.endsWith('sw.js')});
const run=(...args)=>execFileSync(process.execPath,['node_modules/@capacitor/cli/bin/capacitor',...args],{stdio:'inherit'});
if(!existsSync('ios/App/App.xcodeproj'))run('add','ios','--packagemanager','SPM');
run('sync','ios');
const folder='ios/App/App';
const plist=folder+'/Info.plist';
for(const [key,value] of Object.entries({
  NSPhotoLibraryUsageDescription:'Välj vilka bilder PicFinder får importera och söka i lokalt.',
  NSCameraUsageDescription:'Ta ett foto och lägg till det i ditt privata bibliotek.',
  CFBundleDevelopmentRegion:'sv',
  UIStatusBarStyle:'UIStatusBarStyleLightContent'
})){
 execFileSync('plutil',['-replace',key,'-string',value,plist]);
}
const icon=folder+'/Assets.xcassets/AppIcon.appiconset';
copyFileSync('PicFinder.png',icon+'/PicFinder.png');
writeFileSync(icon+'/Contents.json',JSON.stringify({images:[{filename:'PicFinder.png',idiom:'universal',platform:'ios',size:'1024x1024'}],info:{version:1,author:'xcode'}}));
const project='ios/App/App.xcodeproj/project.pbxproj';
writeFileSync(project,readFileSync(project,'utf8').replace(/TARGETED_DEVICE_FAMILY = [^;]*;/g,'TARGETED_DEVICE_FAMILY = 1;'));
