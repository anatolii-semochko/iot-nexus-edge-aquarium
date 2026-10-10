import { request } from 'src/api/client'

// The aquarium photo gallery's routes (plugins/aquarium/api.ts, AQUARIUM V5).
export const photoUrl = (photo, part = 'original') => `/api/aquarium-photos/${photo.id}/${part}`

export const photosApi = {
  list: (aquariumNodeId, { search, source, offset, limit }) => {
    const q = new URLSearchParams({ aquariumNodeId, offset, limit })
    if (search) q.set('search', search)
    if (source) q.set('source', source)
    return request(`/aquarium-photos?${q}`)
  },
  // null when the aquarium has no photo yet
  latest: (aquariumNodeId) =>
    request(`/aquarium-photos/latest?aquariumNodeId=${aquariumNodeId}`).catch((err) => {
      if (/no photo yet/.test(err.message)) return null
      throw err
    }),
  upload: (aquariumNodeId, file) => {
    const body = new FormData()
    body.append('file', file)
    return request(`/aquarium-photos?aquariumNodeId=${aquariumNodeId}`, { method: 'POST', body })
  },
  rename: (id, title) => request(`/aquarium-photos/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
  remove: (id) => request(`/aquarium-photos/${id}`, { method: 'DELETE' }),
}
