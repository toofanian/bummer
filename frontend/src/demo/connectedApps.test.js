import { describe, it, expect } from 'vitest'
import { createDemoBackend } from './backend'

describe('demo connected apps (#453)', () => {
  it('has a connected Claude whose changes are real and undoable', () => {
    const b = createDemoBackend()
    const { body } = b.handle('GET', '/mcp/changes')
    expect(body.changes.length).toBe(3)
    expect(body.changes[0]).not.toHaveProperty('undo')
    const times = body.changes.map(c => c.created_at)
    expect([...times].sort().reverse()).toEqual(times)
    const tagged = body.changes.find(c => c.tool === 'tag_albums')
    const tagChange = b.state.mcp.changes.find(c => c.id === tagged.id)
    const { tag_id, album_ids } = tagChange.undo[0]
    expect(b.state.collectionAlbums[tag_id]).toEqual(expect.arrayContaining(album_ids))
    expect(b.handle('POST', `/mcp/changes/${tagged.id}/undo`).status).toBe(200)
    for (const id of album_ids) expect(b.state.collectionAlbums[tag_id]).not.toContain(id)
    expect(b.handle('POST', `/mcp/changes/${tagged.id}/undo`).status).toBe(409)
  })

  it('rotation undo keeps albums the user changed since', () => {
    const b = createDemoBackend()
    const change = b.handle('GET', '/mcp/changes').body.changes.find(c => c.tool === 'set_rotation')
    const ids = Object.keys(b.state.mcp.changes.find(c => c.id === change.id).undo[0].previous)
    b.handle('PUT', `/metadata/${ids[0]}/rotation`, { rotation: 'low' })
    expect(b.handle('POST', `/mcp/changes/${change.id}/undo`).body.kept_later_edits).toBe(1)
    expect(b.state.rotations[ids[0]]).toBe('low')
    expect(b.state.rotations[ids[1]]).toBeUndefined()
  })

  it('fakes the OAuth consent and grants API', () => {
    const b = createDemoBackend()
    expect(b.oauth.getAuthorizationDetails('x').client.name).toBe('Claude')
    expect(b.oauth.listGrants()).toHaveLength(1)
    b.oauth.revokeGrant({ clientId: 'demo-claude' })
    expect(b.oauth.listGrants()).toHaveLength(0)
    b.oauth.approveAuthorization('x')
    expect(b.oauth.listGrants()).toHaveLength(1)
  })
})
