"use client"

import { useRouter } from "next/navigation"
import { useRef, useState } from "react"
import { strings, type UploadError } from "@/lib/strings"

const MAX_PHOTOS = 100

type Purpose = "considering" | "inspiration"

async function send(
  file: File,
  purpose?: Purpose
): Promise<UploadError | null> {
  try {
    const response = await fetch(`/api/pieces${purpose ? `?${purpose}` : ""}`, {
      method: "POST",
      body: file,
    })
    if (response.ok) return null
    // A reverse proxy may refuse a big photo before the app sees it.
    if (response.status === 413) return "tooBig"
    const { error } = await response.json()
    return error in strings.uploadErrors ? error : "failed"
  } catch {
    return "failed"
  }
}

/** Sends photos one at a time, so one bad file never loses the others. */
export function useUploads({
  purpose,
}: {
  /** What a photo is for, when it does not go in the closet. */
  purpose?: Purpose
} = {}) {
  const router = useRouter()
  const busy = useRef(false)
  const [progress, setProgress] = useState("")
  const [problem, setProblem] = useState("")
  const t = strings.closet

  async function upload(files: File[]) {
    if (!files.length || busy.current) return
    if (files.length > MAX_PHOTOS) {
      setProblem(t.tooManyPhotos(MAX_PHOTOS))
      return
    }
    busy.current = true
    setProblem("")
    const failed = new Map<UploadError, string[]>()
    for (const [i, file] of files.entries()) {
      setProgress(
        purpose === "considering"
          ? strings.buying.uploading
          : (purpose ? strings.inspiration : t).uploading(i + 1, files.length)
      )
      const error = await send(file, purpose)
      if (!error) {
        router.refresh()
        continue
      }
      // These would fail for every remaining photo as well.
      const stop =
        error === "full" ||
        error === "tooManyInspirations" ||
        error === "signedOut"
      const names = (stop ? files.slice(i) : [file]).map((f) => f.name)
      failed.set(error, [...(failed.get(error) ?? []), ...names])
      if (stop) break
    }
    setProblem(
      [...failed]
        .map(([error, names]) =>
          t.notAdded(names.join(", "), strings.uploadErrors[error])
        )
        .join(" ")
    )
    setProgress("")
    busy.current = false
  }

  return { upload, progress, problem }
}
