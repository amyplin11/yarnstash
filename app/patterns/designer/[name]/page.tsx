'use client'

import { use, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/lib/auth/AuthContext'
import { Card } from '@/app/components/ui/Card'
import { PatternCard } from '@/app/components/patterns/PatternCard'
import { sameDesigner } from '@/lib/patterns/designer'
import type { Pattern } from '@/lib/types/pattern'

function decode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** Every pattern in the knitter's library by one designer. */
export default function DesignerPage({ params }: { params: Promise<{ name: string }> }) {
  const designer = decode(use(params).name)
  const { user, loading: authLoading } = useAuth()
  const userId = user?.id
  const router = useRouter()
  const [patterns, setPatterns] = useState<Pattern[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!authLoading && !userId) router.push('/auth/login')
  }, [userId, authLoading, router])

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    fetch('/api/patterns')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to fetch patterns')
        return res.json()
      })
      .then((data) => {
        if (!cancelled) setPatterns(data.patterns ?? [])
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const theirs = patterns?.filter((p) => sameDesigner(p.designer, designer)) ?? []

  return (
    <div className="min-h-screen bg-background">
      <main className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        <Link
          href="/patterns"
          className="mb-6 inline-flex items-center text-sm text-foreground/60 hover:text-foreground transition-colors"
        >
          <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          All Patterns
        </Link>
        <h1 className="font-display text-5xl tracking-tight text-ink mb-3">{designer}</h1>
        <p className="text-foreground/70 mb-8">
          {patterns
            ? `${theirs.length} ${theirs.length === 1 ? 'pattern' : 'patterns'} in your library`
            : failed
              ? ''
              : 'Loading patterns...'}
        </p>

        {failed ? (
          <Card className="p-8 text-center">
            <p className="text-foreground/70">Couldn&apos;t load your patterns. Reload to try again.</p>
          </Card>
        ) : patterns && theirs.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-foreground/70">You don&apos;t have any patterns by {designer}.</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {theirs.map((pattern) => (
              <PatternCard key={pattern.id} pattern={pattern} />
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
