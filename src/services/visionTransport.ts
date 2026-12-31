// Scoped to @mediapipe/tasks-vision. Only the application's pinned asset
// list in localVision.ts may fetch remote data, before the SDK starts.
export const visionFetch: typeof fetch = (input,init) => {
  const request = typeof input==='object' && 'url' in input ? input : undefined;
  const url = request?.url ?? String(input);
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  if(method!=='GET'||!url.startsWith('blob:')){
    return Promise.reject(new TypeError('Local vision accepts only blob resources'));
  }
  return globalThis.fetch(input,init);
};
