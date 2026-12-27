// Imported first by main.jsx, so it runs before any module reads storage.
import { restoreRealAccountOnBoot } from './install'

if (__DEMO_MODE__) restoreRealAccountOnBoot()
