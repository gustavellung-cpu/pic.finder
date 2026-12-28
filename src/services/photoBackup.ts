import {DEFAULT_PHOTO_LIBRARIES, type IndexedAsset} from './picfinderEngine';
import {photoData} from './photoStore';
type ExportPort = {postMessage: (command: string) => void; onmessage: ((event: MessageEvent<string>) => void) | null};

export async function exportPhotos(assets: IndexedAsset[], progress: (value: string) => void) {
  const port = (window as Window & {PicFinderExport?: ExportPort}).PicFinderExport;
  const parts: Blob[] = [];
  let started = false;
  function command(data: string) {
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Export timeout')), data === 'start' ? 300000 : 60000);
      port!.onmessage = event => {
        clearTimeout(timer);
        if (event.data === 'error') reject(new Error('Export failed'));
        else resolve(event.data);
      };
      port!.postMessage(data);
    });
  }
  async function write(text: string) {
    if (!port) { parts.push(new Blob([text])); return; }
    for (let i = 0; i < text.length; i += 196608) {
      if (await command('data:' + text.slice(i, i + 196608)) !== 'next') throw new Error('Export failed');
    }
  }
  try {
    if (port) {
      if (await command('start') !== 'ready') return false;
      started = true;
    }
    const header = JSON.stringify({version: 2, exportedAt: new Date().toISOString(), libraries: DEFAULT_PHOTO_LIBRARIES});
    await write(header.slice(0, -1) + ',"assets":[');
    for (const [i, asset] of assets.entries()) {
      if (i % 5 === 0) progress('Exporterar ' + (i + 1) + ' av ' + assets.length);
      const imageUrl = await photoData(asset.imageUrl);
      const thumbnailUrl = asset.thumbnailUrl ? await photoData(asset.thumbnailUrl) : undefined;
      await write((i ? ',' : '') + JSON.stringify({...asset, imageUrl, thumbnailUrl}));
    }
    await write(']}');
    if (port) return await command('finish') === 'saved';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(parts, {type: 'application/json'}));
    link.download = 'PicFinder-bibliotek.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    return true;
  } catch (e) {
    if (started) port?.postMessage('cancel');
    throw e;
  } finally { if (port) port.onmessage = null; }
}
