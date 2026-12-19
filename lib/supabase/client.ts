import { createClient, SupabaseClient } from '@supabase/supabase-js'

let _supabase: SupabaseClient | null = null

export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop, receiver) {
    if (!_supabase) {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
      const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
      if (!supabaseUrl || !supabaseKey) {
        throw new Error('Supabase environment variables are not configured')
      }
      _supabase = createClient(supabaseUrl, supabaseKey, {
        auth: {
          storage: {
            getItem: (key: string) => {
              if (typeof window === 'undefined') return null
              const raw = document.cookie
                .split('; ')
                .find((row) => row.startsWith(`${key}=`))
                ?.split('=')[1]
              if (!raw) return null
              // The server client writes this cookie through Next's
              // cookies().set(), which URL-encodes the value. Read raw, that
              // is `%7B%22access_token…`, which auth-js can't parse, so the
              // session is dropped and the user is signed out. A raw session
              // never starts with '%' (it's JSON or `base64-…`), so decoding
              // only those is safe.
              if (!raw.startsWith('%')) return raw
              try {
                return decodeURIComponent(raw)
              } catch {
                return null
              }
            },
            setItem: (key: string, value: string) => {
              if (typeof window === 'undefined') return
              document.cookie = `${key}=${value}; path=/; max-age=${60 * 60 * 24 * 7}; SameSite=Lax${
                process.env.NODE_ENV === 'production' ? '; Secure' : ''
              }`
            },
            removeItem: (key: string) => {
              if (typeof window === 'undefined') return
              document.cookie = `${key}=; path=/; max-age=0`
            },
          },
        },
      })
    }
    return Reflect.get(_supabase, prop, receiver)
  },
})
