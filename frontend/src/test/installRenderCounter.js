// Import this first in a test file, before anything that loads React:
// React looks for the hook once, when react-dom loads.
import { installRenderCounter } from './renderCounter'

export const renders = installRenderCounter()
