// The demo's bundled album covers (src/demo/covers/, #378) are only for demo
// builds. Vite emits every image a module imports as soon as it loads that
// module, even when the code using it is later dropped, so in every other build
// each cover is replaced by an empty URL before Vite sees the file.
const DEMO_COVER = /\/src\/demo\/covers\/[^/]+\.jpg\?url$/

export function demoCoversPlugin(demoMode) {
  return {
    name: 'demo-covers-only-in-demo',
    enforce: 'pre',
    apply: 'build',
    load(id) {
      if (!demoMode && DEMO_COVER.test(id)) return 'export default ""'
    },
  }
}
