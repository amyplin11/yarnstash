'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/lib/auth/AuthContext'
import { Card } from '@/app/components/ui/Card'
import { Button } from '@/app/components/ui/Button'
import { PlusIcon } from '@/app/components/ui/icons'
import { useDialog } from '@/app/components/ui/DialogProvider'
import { Pattern } from '@/lib/types/pattern'
import { activeProjects, doneProjects, isActiveProject, isDoneProject } from '@/lib/patterns/progress'
import { ActiveProjectCard } from '@/app/components/patterns/ActiveProjectCard'
import { PatternCard } from '@/app/components/patterns/PatternCard'

export default function PatternsPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const { confirm } = useDialog()
  const [patterns, setPatterns] = useState<Pattern[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/auth/login')
    }
  }, [user, authLoading, router])

  useEffect(() => {
    if (user) {
      fetchPatterns()
    }
  }, [user])

  const fetchPatterns = async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch('/api/patterns')
      if (!response.ok) throw new Error('Failed to fetch patterns')

      const data = await response.json()
      setPatterns(data.patterns || [])
    } catch (err) {
      console.error('Error fetching patterns:', err)
      setError('Failed to load patterns')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (e: React.MouseEvent, patternId: string, patternName: string) => {
    e.preventDefault()
    e.stopPropagation()

    const ok = await confirm({
      title: `Delete “${patternName}”?`,
      message: 'This removes the pattern and its PDF. It can’t be undone.',
      confirmLabel: 'Delete pattern',
      destructive: true,
    })
    if (!ok) return

    setDeletingId(patternId)
    try {
      const response = await fetch(`/api/patterns/${patternId}`, { method: 'DELETE' })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to delete pattern')
      }
      setPatterns((prev) => prev.filter((p) => p.id !== patternId))
    } catch (err) {
      console.error('Delete error:', err)
      setError(err instanceof Error ? err.message : 'Failed to delete pattern')
    } finally {
      setDeletingId(null)
    }
  }

  // Shared with the dashboard so both pages agree on what is on the needles.
  const inProgress = activeProjects(patterns)
  const done = doneProjects(patterns)
  // Everything in neither, so nothing is listed twice.
  const restOfLibrary = patterns.filter((p) => !isActiveProject(p) && !isDoneProject(p))

  const card = (pattern: Pattern) => (
    <PatternCard
      key={pattern.id}
      pattern={pattern}
      onDelete={handleDelete}
      deleting={deletingId === pattern.id}
    />
  )

  if (loading || authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="text-6xl mb-4 animate-bounce">📄</div>
          <p className="text-foreground/70">Loading patterns...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <main className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        {/* Header */}
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="font-display text-5xl tracking-tight text-ink mb-3">
              My Patterns
            </h1>
            <p className="text-foreground/70">
              Your uploaded knitting patterns with extracted instructions
            </p>
          </div>
          <Link href="/patterns/upload">
            <Button variant="primary" size="lg">
              <PlusIcon className="h-5 w-5" />
              Upload Pattern
            </Button>
          </Link>
        </div>

        {/* Error Message */}
        {error && (
          <Card className="p-4 mb-8 bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-800">
            <div className="flex items-start gap-3">
              <span className="text-2xl">⚠️</span>
              <p className="text-sm text-foreground/90">{error}</p>
            </div>
          </Card>
        )}

        {/* Current projects — patterns with an open progress row, most recent first */}
        {patterns.length > 0 && (
          <section className="mb-14">
            <div className="mb-6">
              <p className="mb-3 flex items-center gap-4 text-terracotta">
                <span className="h-px w-10 bg-terracotta" aria-hidden="true" />
                <span className="eyebrow">On the needles</span>
              </p>
              <h2 className="font-display text-4xl tracking-tight text-ink">Current Projects</h2>
            </div>

            {inProgress.length === 0 ? (
              <Card className="p-8 text-center">
                <p className="text-foreground/70">
                  Nothing on the needles yet. Open a pattern and hit Start project — it will
                  show up here.
                </p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {inProgress.map((pattern) => (
                  <ActiveProjectCard key={pattern.id} pattern={pattern} />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Patterns Grid */}
        {patterns.length === 0 ? (
          <Card className="p-12 text-center">
            <div className="text-6xl mb-4">📄</div>
            <h2 className="text-2xl font-semibold text-foreground mb-2">
              No patterns yet
            </h2>
            <p className="text-foreground/70 mb-6">
              Upload your first knitting pattern to get started!
            </p>
            <Link href="/patterns/upload">
              <Button variant="primary" size="lg">
                Upload Pattern
              </Button>
            </Link>
          </Card>
        ) : (
          <>
            {done.length > 0 && (
              <PatternSection title="Done Projects" className="mb-14">
                {done.map(card)}
              </PatternSection>
            )}
            {restOfLibrary.length > 0 && (
              <PatternSection
                title={inProgress.length + done.length > 0 ? 'The Rest of the Library' : 'All Patterns'}
              >
                {restOfLibrary.map(card)}
              </PatternSection>
            )}
          </>
        )}
      </main>
    </div>
  )
}

function PatternSection({
  title,
  className = '',
  children,
}: {
  title: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={className}>
      <h2 className="font-display text-4xl tracking-tight text-ink mb-6">{title}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">{children}</div>
    </section>
  )
}
