import {copyFileSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {stageModels} from './models.mjs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
execFileSync(process.execPath,['build-pages.mjs','--iphone'],{cwd:'../..',stdio:'inherit'});
stageModels('www/models');
const run=(...args)=>execFileSync(process.execPath,['node_modules/@capacitor/cli/bin/capacitor',...args],{stdio:'inherit'});
if(!existsSync('ios/App/App.xcodeproj'))run('add','ios','--packagemanager','SPM');
run('sync','ios');
const folder='ios/App/App';
const plist=folder+'/Info.plist';
for(const [key,value] of Object.entries({
  NSPhotoLibraryUsageDescription:'Låt PicFinder hitta och analysera dina bilder på denna iPhone. Full åtkomst inkluderar även nya bilder. Originalen ändras inte.',
  NSCameraUsageDescription:'Ta ett foto och lägg till det i ditt privata bibliotek.',
  CFBundleDevelopmentRegion:'sv',
  UIStatusBarStyle:'UIStatusBarStyleLightContent'
})){
 execFileSync('plutil',['-replace',key,'-string',value,plist]);
}
const icon=folder+'/Assets.xcassets/AppIcon.appiconset';
execFileSync('plutil',['-replace','PHPhotoLibraryPreventAutomaticLimitedAccessAlert','-bool','YES',plist]);
const delegate=folder+'/SceneDelegate.swift';
const scene=readFileSync(delegate,'utf8').split('// PicFinder PhotoKit')[0].replace(/^import WebKit\r?\n/,'')
  .replace('CAPBridgeViewController()','PicFinderController()').trimEnd();
if(!scene.includes('PicFinderController()'))throw Error('Missing PhotoKit controller');
writeFileSync(delegate,'import WebKit\n'+scene+'\n// PicFinder PhotoKit\n'+readFileSync('PhotoLibrary.swift','utf8'));
copyFileSync('PicFinder.png',icon+'/PicFinder.png');
writeFileSync(icon+'/Contents.json',JSON.stringify({images:[{filename:'PicFinder.png',idiom:'universal',platform:'ios',size:'1024x1024'}],info:{version:1,author:'xcode'}}));
const project='ios/App/App.xcodeproj/project.pbxproj';
writeFileSync(project,readFileSync(project,'utf8').replace(/TARGETED_DEVICE_FAMILY = [^;]*;/g,'TARGETED_DEVICE_FAMILY = 1;'));
