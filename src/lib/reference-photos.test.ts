import { beforeEach, describe, expect, it, vi } from 'vitest'

const findMany = vi.fn()
const update = vi.fn()
vi.mock('@/lib/prisma', () => ({ prisma: { species: { findMany, update } } }))

const { fillMissingPhotos } = await import('./reference-photos')

const photo = {
  inatTaxonId: 1,
  photoUrl: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1/medium.jpeg',
  photoAttribution: '(c) someone, CC BY',
  photoLicence: 'CC BY',
  photoSourceUrl: 'https://www.inaturalist.org/photos/1',
}

describe('fillMissingPhotos', () => {
  beforeEach(() => {
    findMany.mockReset()
    update.mockReset()
  })

  it('only asks for species without a photo, never the Unidentified placeholder', async () => {
    findMany.mockResolvedValue([])
    await fillMissingPhotos({ finder: vi.fn(), pauseMs: 0 })
    expect(findMany.mock.calls[0][0].where).toEqual({ photoUrl: null, slug: { not: 'unidentified' } })
  })

  it('saves a photo found on iNaturalist', async () => {
    findMany.mockResolvedValue([{ id: 'a', scientificName: 'Viburnum opulus L.' }])
    const result = await fillMissingPhotos({ finder: vi.fn().mockResolvedValue(photo), pauseMs: 0 })
    expect(update).toHaveBeenCalledWith({ where: { id: 'a' }, data: photo })
    expect(result).toEqual({ checked: 1, found: 1 })
  })

  it('keeps going when one species has no photo or iNaturalist fails', async () => {
    findMany.mockResolvedValue([
      { id: 'a', scientificName: 'Dioscorea soso' },
      { id: 'b', scientificName: 'Eucalyptus badjensis' },
      { id: 'c', scientificName: 'Quercus robur' },
    ])
    const finder = vi
      .fn()
      .mockResolvedValueOnce({ ...photo, photoUrl: null, photoAttribution: null, photoLicence: null, photoSourceUrl: null })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(photo)
    const result = await fillMissingPhotos({ finder, pauseMs: 0 })
    expect(finder).toHaveBeenCalledTimes(3)
    expect(update).toHaveBeenCalledTimes(3)
    expect(result).toEqual({ checked: 3, found: 1 })
  })
})
