import { prisma } from '@/lib/prisma'
import { findReferencePhoto, type ReferencePhoto } from '@/lib/inaturalist'

/** Species looked at per run: keeps the daily cron well inside its time limit and polite to iNaturalist. */
const MAX_PER_RUN = 25
const PAUSE_MS = 1000

export interface PhotoFillResult {
  checked: number
  found: number
}

type Finder = (scientificName: string) => Promise<ReferencePhoto | null>

/**
 * Looks again on iNaturalist for every species that still has no reference photo
 * (nobody uploads photos to hortlog, so this is the only way a species gets one).
 * A species with no openly licensed photo yet is simply tried again next run.
 */
export async function fillMissingPhotos(
  { finder = findReferencePhoto, pauseMs = PAUSE_MS }: { finder?: Finder; pauseMs?: number } = {},
): Promise<PhotoFillResult> {
  const species = await prisma.species.findMany({
    where: { photoUrl: null, slug: { not: 'unidentified' } },
    select: { id: true, scientificName: true },
    // Least recently tried first, so a run that stops early doesn't keep retrying the same ones
    orderBy: { updatedAt: 'asc' },
    take: MAX_PER_RUN,
  })

  let found = 0
  for (const [i, s] of species.entries()) {
    if (i > 0 && pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs))
    const photo = await finder(s.scientificName)
    if (photo) {
      await prisma.species.update({ where: { id: s.id }, data: photo })
      if (photo.photoUrl) found++
    } else {
      // iNaturalist unreachable: touch updatedAt so the next run starts with others
      await prisma.species.update({ where: { id: s.id }, data: { updatedAt: new Date() } })
    }
  }
  return { checked: species.length, found }
}
