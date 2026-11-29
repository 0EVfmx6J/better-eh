import type { ReadingGallery, SitePage } from '@better-eh/core'
import { usePagedHistoryStore, type ReaderSnapshot } from '../stores/paged-history'
import { captureScrollPosition, type GalleryScrollPosition } from '../utils/gallery-scroll'
import type { LibraryPage } from '../utils/reading-library-route'

type Page = SitePage | LibraryPage

export interface QueuePosition {
  chapters: readonly ReadingGallery[]
  chapter: number
}

interface NavigationState {
  entryId?: string
  betterEh?: boolean
  previousUrl?: string
  previousKind?: Page['kind']
  readingQueue?: QueuePosition
}

export function navigationState(): NavigationState | null {
  return history.state
}

function newHistoryId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(2))).join('-')
}

export function useNavigationHistory() {
  const pagedHistory = usePagedHistoryStore()
  const scrollPositions = new Map<string, GalleryScrollPosition>()
  let entryId = navigationState()?.entryId ?? newHistoryId()
  if (!navigationState()?.entryId) history.replaceState({ ...navigationState(), entryId }, '')

  function isCurrentEntry(): boolean {
    return navigationState()?.entryId === entryId
  }

  function remember(
    url: string,
    page: Page,
    viewport: HTMLElement | null,
    source: EventTarget | null | undefined,
    reader?: Omit<ReaderSnapshot, 'url'>,
  ): void {
    if (page.kind === 'reader') {
      if (reader) pagedHistory.saveReader(entryId, { url, ...reader })
      return
    }
    const position = captureScrollPosition(viewport, source)
    if (page.kind === 'catalog' || page.kind === 'gallery') pagedHistory.save(entryId, { url, page, ...position })
    else scrollPositions.set(url, position)
  }

  function commit(
    url: string,
    previousUrl: string,
    previousKind: Page['kind'],
    readingQueue: QueuePosition | undefined,
    push: boolean,
  ): void {
    const previous = navigationState()
    const nextId = push ? newHistoryId() : (previous?.entryId ?? newHistoryId())
    const state = { ...previous, entryId: nextId, readingQueue } satisfies NavigationState
    if (push) {
      history.pushState({ entryId: nextId, betterEh: true, previousUrl, previousKind, readingQueue }, '', url)
    } else if (url !== location.href || state.readingQueue || previous?.readingQueue || !previous?.entryId) {
      history.replaceState(state, '', url)
    }
    entryId = nextId
  }

  return {
    remember,
    commit,
    isCurrentEntry,
    restorePage: pagedHistory.restore,
    restoreReader: pagedHistory.restoreReader,
    restoreScrollPosition: (url: string) => scrollPositions.get(url),
    clearCatalogs: pagedHistory.clearCatalogs,
    updateGalleryFavorite: pagedHistory.updateGalleryFavorite,
  }
}
