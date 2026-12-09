import { AuthError, handleAuthCallback, updateUser } from '@netlify/identity'
import { useRouter } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const TOKENS = [
  'confirmation_token',
  'recovery_token',
  'invite_token',
  'email_change_token',
  'access_token',
]

/**
 * Handles links from ZOVA account emails (confirm sign-up, reset password).
 * They land on the site with a token in the URL hash.
 */
export function AuthCallback() {
  const router = useRouter()
  const [recovering, setRecovering] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1))
    if (!TOKENS.some((t) => params.has(t))) return
    let active = true
    handleAuthCallback()
      .then(async (result) => {
        if (!active || !result) return
        if (result.type === 'recovery') {
          setRecovering(true)
          return
        }
        if (result.type === 'confirmation' || result.type === 'oauth') {
          toast.success(
            result.type === 'confirmation'
              ? 'Email confirmed — welcome to ZOVA!'
              : 'Logged in',
          )
          await router.invalidate()
          await router.navigate({ to: '/app' })
        } else if (result.type === 'email_change') {
          toast.success('Email address updated')
        }
      })
      .catch((err) => {
        toast.error(
          err instanceof AuthError
            ? 'This link has expired or was already used. Please log in.'
            : 'We could not process that link.',
        )
      })
    return () => {
      active = false
    }
  }, [router])

  return (
    <Dialog
      open={recovering}
      onOpenChange={(o) => !pending && setRecovering(o)}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Choose a new password</DialogTitle>
          <DialogDescription>
            Enter a new password for your ZOVA account.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault()
            const password = String(
              new FormData(e.currentTarget).get('password') ?? '',
            )
            if (password.length < 8) {
              setError('Use at least 8 characters.')
              return
            }
            setPending(true)
            setError(null)
            try {
              await updateUser({ password })
              setRecovering(false)
              toast.success('Password updated')
              await router.invalidate()
              await router.navigate({ to: '/app' })
            } catch (err) {
              setError(
                err instanceof AuthError
                  ? err.message
                  : 'Could not update the password.',
              )
            } finally {
              setPending(false)
            }
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending && (
              <Loader2 className="animate-spin motion-reduce:animate-none" />
            )}
            Save password
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
