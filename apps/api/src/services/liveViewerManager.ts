/**
 * liveViewerManager.ts
 * Tracks active unique live viewers per profile username using Socket.IO connections.
 * Deduplicates by viewerKey (user/session identifier) so page refreshes or multiple tabs
 * from the same viewer do not inflate the active viewer count.
 */

class LiveViewerManager {
  // username (lowercase) -> Map<viewerKey, Set<socketId>>
  private rooms = new Map<string, Map<string, Set<string>>>();

  private normalizeUsername(username?: string | null): string {
    return typeof username === 'string' ? username.trim().toLowerCase() : '';
  }

  public joinViewer(username: string, viewerKey: string, socketId: string): number {
    const cleanUser = this.normalizeUsername(username);
    if (!cleanUser || !socketId) return 0;

    const cleanKey = (viewerKey || socketId).trim() || socketId;
    let profileViewers = this.rooms.get(cleanUser);
    if (!profileViewers) {
      profileViewers = new Map<string, Set<string>>();
      this.rooms.set(cleanUser, profileViewers);
    }

    let socketSet = profileViewers.get(cleanKey);
    if (!socketSet) {
      socketSet = new Set<string>();
      profileViewers.set(cleanKey, socketSet);
    }
    socketSet.add(socketId);

    return profileViewers.size;
  }

  public leaveViewer(username: string, socketId: string): number {
    const cleanUser = this.normalizeUsername(username);
    if (!cleanUser || !socketId) return 0;

    const profileViewers = this.rooms.get(cleanUser);
    if (!profileViewers) return 0;

    for (const [viewerKey, socketSet] of profileViewers.entries()) {
      if (socketSet.delete(socketId) && socketSet.size === 0) {
        profileViewers.delete(viewerKey);
      }
    }

    const count = profileViewers.size;
    if (count === 0) {
      this.rooms.delete(cleanUser);
    }
    return count;
  }

  public disconnectSocket(socketId: string): Array<{ username: string; viewerCount: number }> {
    if (!socketId) return [];
    const updates: Array<{ username: string; viewerCount: number }> = [];

    for (const [cleanUser, profileViewers] of this.rooms.entries()) {
      let changed = false;
      for (const [viewerKey, socketSet] of profileViewers.entries()) {
        if (socketSet.delete(socketId)) {
          changed = true;
          if (socketSet.size === 0) {
            profileViewers.delete(viewerKey);
          }
        }
      }
      if (changed) {
        const count = profileViewers.size;
        if (count === 0) {
          this.rooms.delete(cleanUser);
        }
        updates.push({ username: cleanUser, viewerCount: count });
      }
    }

    return updates;
  }

  public getViewerCount(username: string): number {
    const cleanUser = this.normalizeUsername(username);
    if (!cleanUser) return 0;
    return this.rooms.get(cleanUser)?.size || 0;
  }
}

export const liveViewerManager = new LiveViewerManager();
export { LiveViewerManager };
