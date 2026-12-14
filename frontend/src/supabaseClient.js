/* global __DEMO_MODE__ */
import { createClient } from '@supabase/supabase-js'
import { demoActive, getDemoSupabase } from './demo/install'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// Demo mode (preview deploys only, see src/demo/gate.js): a fake client that is
// always signed in as the demo user. __DEMO_MODE__ is a build-time constant, so
// in every other build this branch and the demo code are removed.
const useDemo = __DEMO_MODE__ && demoActive()

if (!useDemo && (!url || !key)) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY — check Vercel env vars')
}

const supabase = useDemo ? getDemoSupabase() : createClient(url || '', key || '')

export default supabase
