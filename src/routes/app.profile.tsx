import { createFileRoute } from '@tanstack/react-router'
import {
  AtSign,
  Camera,
  Loader2,
  Lock,
  Mail,
  Pencil,
  Share2,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Avatar,
  OfficialCover,
  RoleCaption,
  Verified,
} from '@/components/zova/avatar'
import { BottomNav } from '@/components/zova/bottom-nav'
import { FollowListDialog, Stat } from '@/components/zova/follow'
import type { FollowKind } from '@/components/zova/follow'
import { ScreenHeader } from '@/components/zova/screen-header'
import { Row } from '@/components/zova/settings-row'
import { getMyFollowStats } from '@/lib/zova/api.functions'
import { imageFileToDataUrl } from '@/lib/zova/image'
import { cn } from '@/lib/utils'
import { useZova } from '@/lib/zova/store'

export const Route = createFileRoute('/app/profile')({
  head: () => ({ meta: [{ title: 'ZOVA · Profile' }] }),
  component: ProfileScreen,
})

function ProfileScreen() {
  const { me, chats, updateProfile, updateAvatar } = useZova()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(me)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const [stats, setStats] = useState<{
    followers: number
    following: number
  } | null>(null)
  const [list, setList] = useState<FollowKind | null>(null)

  const loadStats = useCallback(() => {
    getMyFollowStats()
      .then((r) => setStats({ followers: r.followers, following: r.following }))
      .catch(() => setStats((v) => v ?? { followers: 0, following: 0 }))
  }, [])
  useEffect(() => {
    let alive = true
    const run = () =>
      getMyFollowStats()
        .then((r) => {
          if (alive)
            setStats({ followers: r.followers, following: r.following })
        })
        .catch(() => {
          if (alive) setStats((v) => v ?? { followers: 0, following: 0 })
        })
    void run()
    const t = setInterval(() => void run(), 30_000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  const pickPhoto = () => fileRef.current?.click()

  const onPhoto = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast('Please choose an image file')
      return
    }
    setPhotoBusy(true)
    try {
      const dataUrl = await imageFileToDataUrl(file)
      await updateAvatar(dataUrl)
      toast('Profile photo updated')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update the photo')
    } finally {
      setPhotoBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const removePhoto = async () => {
    setPhotoBusy(true)
    try {
      await updateAvatar(null)
      toast('Profile photo removed')
    } catch {
      toast('Could not remove the photo')
    } finally {
      setPhotoBusy(false)
    }
  }

  const share = async () => {
    const url = `${window.location.origin}/login`
    try {
      if (navigator.share)
        await navigator.share({
          title: 'Chat with me on ZOVA',
          text: `Find me on ZOVA: @${me.username}`,
          url,
        })
      else {
        await navigator.clipboard.writeText(
          `Find me on ZOVA: @${me.username} — ${url}`,
        )
        toast('Invite copied')
      }
    } catch {
      /* user cancelled */
    }
  }

  return (
    <>
      <ScreenHeader title="Profile" />
      <div className="zova-scroll flex-1 overflow-y-auto p-5">
        <section
          className={cn(
            'relative flex flex-col items-center overflow-hidden rounded-[20px] bg-muted px-5 py-7 text-center',
            me.verified && 'pt-14',
          )}
        >
          {me.verified && <OfficialCover role={me.role} />}
          <div className="relative">
            <Avatar
              person={me}
              size="lg"
              showOnline={false}
              className="shadow-[0_4px_16px_rgb(30_136_229/0.3)]"
            />
            <button
              type="button"
              onClick={pickPhoto}
              disabled={photoBusy}
              aria-label={
                me.avatarUrl ? 'Change profile photo' : 'Add profile photo'
              }
              className="absolute right-0 bottom-0 grid size-8 place-items-center rounded-full border-2 border-muted bg-primary text-primary-foreground shadow-md transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
            >
              {photoBusy ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <Camera className="size-4" />
              )}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              aria-hidden
              tabIndex={-1}
              onChange={(e) => void onPhoto(e.target.files?.[0])}
            />
          </div>
          <h2 className="mt-3 flex items-center justify-center gap-1.5 text-[22px] font-bold tracking-tight">
            {me.name}
            {me.verified && (
              <Verified className="size-5" founder={me.role === 'founder'} />
            )}
          </h2>
          <p className="text-sm text-muted-foreground">@{me.username}</p>
          <RoleCaption person={me} />
          <p className="mt-2.5 max-w-72 text-[13px] leading-relaxed text-muted-foreground">
            {me.bio}
          </p>
          <div className="mt-5 flex gap-8">
            <Stat
              value={stats?.followers ?? null}
              label="Followers"
              onClick={() => setList('followers')}
            />
            <Stat
              value={stats?.following ?? null}
              label="Following"
              onClick={() => setList('following')}
            />
            <Stat value={chats.length} label="Chats" />
          </div>
          <div className="mt-5 flex w-full gap-2">
            <Button
              className="flex-1"
              onClick={() => {
                setDraft(me)
                setError(null)
                setEditing(true)
              }}
            >
              <Pencil /> Edit profile
            </Button>
            <Button variant="outline" className="flex-1" onClick={share}>
              <Share2 /> Share
            </Button>
          </div>
        </section>

        <h3 className="mt-6 px-1 pb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
          Account
        </h3>
        <Row icon={<AtSign />} label="Username" value={`@${me.username}`} />
        <Row icon={<Mail />} label="Email" value={me.email} />
        <Row
          icon={<Lock />}
          label="Privacy"
          value={me.showPresence ? 'Online visible' : 'Hidden'}
        />
      </div>
      <BottomNav />

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
            <DialogDescription>
              This is how people see you on ZOVA.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-4">
            <Avatar person={me} size="md" showOnline={false} />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={photoBusy}
                onClick={pickPhoto}
              >
                {photoBusy ? (
                  <Loader2 className="animate-spin motion-reduce:animate-none" />
                ) : (
                  <Camera />
                )}
                {me.avatarUrl ? 'Change photo' : 'Add photo'}
              </Button>
              {me.avatarUrl && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={photoBusy}
                  onClick={() => void removePhoto()}
                  className="text-destructive"
                >
                  <Trash2 /> Remove
                </Button>
              )}
            </div>
          </div>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault()
              setSaving(true)
              setError(null)
              try {
                await updateProfile({
                  name: draft.name,
                  username: draft.username,
                  bio: draft.bio,
                })
                setEditing(false)
                toast('Profile updated')
              } catch (err) {
                setError(
                  err instanceof Error
                    ? err.message
                    : 'Could not save your profile.',
                )
              } finally {
                setSaving(false)
              }
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="p-name">Display name</Label>
              <Input
                id="p-name"
                value={draft.name}
                maxLength={40}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-user">Username</Label>
              <Input
                id="p-user"
                value={draft.username}
                maxLength={24}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    username: e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9_.]/g, ''),
                  })
                }
              />
              <p className="text-xs text-muted-foreground">
                Letters, numbers, dots and underscores. People find you by this.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-bio">Bio</Label>
              <Textarea
                id="p-bio"
                value={draft.bio}
                maxLength={140}
                onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && (
                  <Loader2 className="animate-spin motion-reduce:animate-none" />
                )}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <FollowListDialog
        userId={me.id}
        kind={list}
        ownerName={null}
        onOpenChange={(o) => {
          if (!o) {
            setList(null)
            loadStats()
          }
        }}
      />
    </>
  )
}
