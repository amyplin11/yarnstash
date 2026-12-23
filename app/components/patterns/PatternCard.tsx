'use client'

import Link from 'next/link'
import { Card } from '@/app/components/ui/Card'
import { Badge } from '@/app/components/ui/Badge'
import type { Pattern } from '@/lib/types/pattern'
import { PatternCover } from './PatternCover'
import { DesignerLink } from './DesignerLink'

/** A pattern in the library grid and on a designer's page. */
export function PatternCard({
  pattern,
  onDelete,
  deleting = false,
}: {
  pattern: Pattern
  /** Leave out to show the card without a Delete button. */
  onDelete?: (e: React.MouseEvent, patternId: string, patternName: string) => void
  deleting?: boolean
}) {
  return (
    <Link href={`/patterns/${pattern.id}`}>
      <Card className="flex h-full flex-col overflow-hidden hover:shadow-lg transition-shadow cursor-pointer">
        <PatternCover pattern={pattern} />
        <div className="flex flex-1 flex-col p-6">
          <div className="flex items-start justify-between mb-3">
            <h3 className="text-xl font-semibold text-foreground">
              {pattern.name}
            </h3>
            {!pattern.cover_image_path && <span className="text-2xl">📄</span>}
          </div>

          {pattern.designer && (
            <p className="text-sm text-foreground/70 mb-2">
              by <DesignerLink designer={pattern.designer} inCard />
            </p>
          )}

          {pattern.difficulty && (
            <div className="mb-3">
              <Badge variant="secondary" text={pattern.difficulty} />
            </div>
          )}

          {pattern.pattern_type && (
            <p className="text-sm text-foreground/60 mb-3">
              {pattern.pattern_type}
            </p>
          )}

          <div className="mt-auto pt-4 border-t border-foreground/10 flex items-center justify-between">
            <p className="text-xs text-foreground/50">
              Uploaded {new Date(pattern.created_at!).toLocaleDateString()}
            </p>
            {onDelete && (
              <button
                onClick={(e) => onDelete(e, pattern.id, pattern.name)}
                disabled={deleting}
                className="text-xs text-foreground/40 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-50"
                title="Delete pattern"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            )}
          </div>
        </div>
      </Card>
    </Link>
  )
}
