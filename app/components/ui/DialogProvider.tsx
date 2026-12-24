'use client'

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button } from './Button'

interface DialogOptions {
  title: string
  message?: ReactNode
  /** Label on the button that goes ahead. */
  confirmLabel?: string
}

interface ConfirmOptions extends DialogOptions {
  /** Red button, for deleting things. */
  destructive?: boolean
}

interface DialogApi {
  /** Ask first: resolves true if they go ahead, false if they back out. */
  confirm: (options: ConfirmOptions) => Promise<boolean>
  /** Say something with a single button; resolves when it's dismissed. */
  notify: (options: DialogOptions) => Promise<void>
}

type Pending = ConfirmOptions & { kind: 'confirm' | 'notice'; resolve: (ok: boolean) => void }

const DialogContext = createContext<DialogApi | null>(null)

/** The app's stand-in for the browser's confirm() and alert(). */
export function useDialog(): DialogApi {
  const api = useContext(DialogContext)
  if (!api) throw new Error('useDialog must be used within a DialogProvider')
  return api
}

/**
 * One modal for the whole app, mounted in the root layout. It is a native
 * <dialog>, so the browser holds focus inside it, closes it on Escape and
 * returns focus to whatever opened it.
 */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null)

  const open = useCallback(
    (options: ConfirmOptions, kind: Pending['kind']) =>
      new Promise<boolean>((resolve) => {
        setPending((current) => {
          // Only one at a time: a newer question answers the older one "no".
          current?.resolve(false)
          return { ...options, kind, resolve }
        })
      }),
    []
  )
  const [api] = useState<DialogApi>(() => ({
    confirm: (options) => open(options, 'confirm'),
    notify: (options) => open(options, 'notice').then(() => undefined),
  }))

  return (
    <DialogContext.Provider value={api}>
      {children}
      {pending && (
        <DialogBox
          options={pending}
          onSettle={(ok) => {
            pending.resolve(ok)
            setPending(null)
          }}
        />
      )}
    </DialogContext.Provider>
  )
}

function DialogBox({ options, onSettle }: { options: Pending; onSettle: (ok: boolean) => void }) {
  const { kind, title, message, destructive = false } = options
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const messageId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const settle = (ok: boolean) => {
    // Closed before it unmounts, which is what gives focus back.
    ref.current?.close()
    onSettle(ok)
  }

  return (
    <dialog
      ref={ref}
      role={kind === 'confirm' ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      aria-describedby={message ? messageId : undefined}
      onCancel={(e) => {
        e.preventDefault()
        settle(false)
      }}
      onClick={(e) => {
        // The dialog itself is only hit outside the padded box inside it.
        if (e.target === e.currentTarget) settle(false)
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-line bg-surface p-0 text-ink shadow-[0_30px_80px_-40px_rgba(28,26,23,0.7)] backdrop:bg-ink/40"
    >
      <div className="p-6 sm:p-8">
        <h2 id={titleId} className="font-display text-2xl tracking-tight [overflow-wrap:anywhere]">
          {title}
        </h2>
        {message && (
          <p id={messageId} className="mt-2 text-ink-muted">
            {message}
          </p>
        )}
        {/* Cancel comes first so it is what opens focused: a stray Enter
            must not delete anything. */}
        <div className="mt-7 flex flex-wrap justify-end gap-3">
          {kind === 'confirm' && (
            <Button variant="secondary" onClick={() => settle(false)}>
              Cancel
            </Button>
          )}
          <Button variant={destructive ? 'danger' : 'primary'} onClick={() => settle(true)}>
            {options.confirmLabel ?? 'OK'}
          </Button>
        </div>
      </div>
    </dialog>
  )
}
