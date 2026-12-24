import Link from 'next/link'
import { Card } from '@/app/components/ui/Card'
import type { Pattern } from '@/lib/types/pattern'
import { PatternCover } from './PatternCover'
import { DesignerLink } from './DesignerLink'

/**
 * A pattern being knitted right now, as shown under "Current Projects".
 *
 * Shared by the patterns library and the dashboard so the two cannot drift
 * apart the way their in-progress rules once did.
 */
export function ActiveProjectCard({ pattern }: { pattern: Pattern }) {
  const progress = pattern.progress

  return (
    // Lands on the overview, whose Continue button picks up where you left off.
    <Link href={`/patterns/${pattern.id}`}>
      <Card className="flex h-full flex-col overflow-hidden border-transparent bg-terracotta text-parchment transition-colors hover:bg-terracotta-deep">
        <PatternCover pattern={pattern} doodle />
        <div className="flex flex-1 flex-col p-6">
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-display text-2xl tracking-tight">{pattern.name}</h3>
            <span className="eyebrow shrink-0 rounded-full bg-parchment/15 px-3 py-1">
              In progress
            </span>
          </div>

          {pattern.designer && (
            <p className="mt-2 text-sm text-parchment/75">by <DesignerLink designer={pattern.designer} inCard /></p>
          )}

          <dl className="mt-6 mb-6 space-y-1 text-sm text-parchment/75">
            {progress?.selected_size && (
              <div className="flex gap-2">
                <dt>Size</dt>
                <dd className="font-medium text-parchment">{progress.selected_size}</dd>
              </div>
            )}
            {progress?.row_counter !== undefined && (
              <div className="flex gap-2">
                <dt>Row</dt>
                <dd className="font-medium text-parchment">{progress.row_counter}</dd>
              </div>
            )}
            {progress?.completed_instructions?.length ? (
              <div className="flex gap-2">
                <dt>Steps done</dt>
                <dd className="font-medium text-parchment">
                  {progress.completed_instructions.length}
                </dd>
              </div>
            ) : null}
          </dl>

          <div className="mt-auto flex items-center justify-between border-t border-parchment/20 pt-4 text-sm">
            <span className="text-parchment/70">
              {progress?.last_worked_at
                ? `Last worked ${new Date(progress.last_worked_at).toLocaleDateString()}`
                : 'Just started'}
            </span>
            <span className="font-medium">Open →</span>
          </div>
        </div>
      </Card>
    </Link>
  )
}

/**
 * Loading placeholder with the same box model as `ActiveProjectCard` (padding,
 * line heights, the divider above the footer), so swapping in the real card
 * barely moves anything. Bars are sized to the real card's text: three 2rem
 * lines for the text-2xl title, 1.25rem for each text-sm line.
 */
export function ActiveProjectCardSkeleton({ className = '' }: { className?: string }) {
  const bar = 'rounded-full bg-ink/10'

  return (
    <div aria-hidden="true" className={className}>
      <Card className="h-full animate-pulse border-transparent bg-parchment-deep p-6 hover:shadow-none">
        <div className="flex items-start justify-between gap-3">
          {/* Three title lines (96px). Beside the status pill the title has
              ~185px, so even short names wrap ("Cloud Sweater" takes two,
              "Hannah Sweater V-Neck" three), and the grid row takes the
              tallest card's height. */}
          <div className="flex-1 space-y-1.5">
            <div className={`h-7 w-full ${bar}`} />
            <div className={`h-7 w-full ${bar}`} />
            <div className={`h-7 w-2/5 ${bar}`} />
          </div>
          <div className={`h-6 w-24 shrink-0 ${bar}`} />
        </div>

        <div className={`mt-2 h-5 w-2/5 ${bar}`} />

        <div className="mt-6 space-y-1">
          <div className={`h-5 w-20 ${bar}`} />
          <div className={`h-5 w-16 ${bar}`} />
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-ink/10 pt-4">
          <div className={`h-5 w-32 ${bar}`} />
          <div className={`h-5 w-16 ${bar}`} />
        </div>
      </Card>
    </div>
  )
}
