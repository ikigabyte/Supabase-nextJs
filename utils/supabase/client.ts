import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '@/types/supabase'
import { recordRealtimeDiagnostic } from './realtime-diagnostics'

let supabase: ReturnType<typeof createBrowserClient<Database>> | null = null

export function getBrowserClient() {
  if (!supabase) {
    supabase = createBrowserClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        realtime: {
          worker: typeof Worker !== 'undefined',
          heartbeatCallback: (status) => recordRealtimeDiagnostic('heartbeat', status),
          logger: (kind: string, message: string, data: unknown) => {
            if (kind === 'worker' && message === 'worker error') {
              recordRealtimeDiagnostic('worker', 'worker error')
            } else if (kind === 'transport' && message?.startsWith('connected to')) {
              recordRealtimeDiagnostic('transport', 'OPEN')
            } else if (kind === 'transport' && message === 'close') {
              const event = data as CloseEvent | undefined
              recordRealtimeDiagnostic('transport', 'close', {
                code: event?.code,
                reason: event?.reason,
                wasClean: event?.wasClean,
              })
            } else if (kind === 'transport' && (!message || message === 'error')) {
              recordRealtimeDiagnostic('transport', 'error')
            }
          },
        },
      }
    )
    supabase.auth.onAuthStateChange((event) => {
      recordRealtimeDiagnostic('auth', event)
    })
  }
  return supabase 
}
