// Vite supplies only hashed URLs. No customer images or data are cached here.
const previews = import.meta.glob<string>('../generated-guides/*.webp', {
  eager: true, query: '?url', import: 'default'
});
export function guidePreview(src:string) {
  const name = /^\/guias-ma2\/([a-z0-9-]+)\.png$/.exec(src)?.[1];
  return name ? previews['../generated-guides/' + name + '.webp'] : undefined;
}
