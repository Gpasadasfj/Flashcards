import { db, newId, type Deck, type Folder } from './db'

/** Lo que se puede arrastrar: un mazo o una carpeta. */
export interface MoveItem {
  kind: 'deck' | 'folder'
  id: string
}

/** Ordena las carpetas por nombre, como en la app Archivos. */
export function byName(a: Folder, b: Folder): number {
  return a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' })
}

/** La carpeta y todas las que tiene dentro, a cualquier nivel. */
export function subtree(folders: Folder[], id: string): Set<string> {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const f of folders) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id)
        grew = true
      }
    }
  }
  return out
}

/** Ruta desde la raíz hasta la carpeta (incluida). */
export function pathOf(folders: Folder[], id: string | undefined): Folder[] {
  const map = new Map(folders.map((f) => [f.id, f]))
  const out: Folder[] = []
  const seen = new Set<string>()
  let cur = id ? map.get(id) : undefined
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    out.unshift(cur)
    cur = cur.parentId ? map.get(cur.parentId) : undefined
  }
  return out
}

/** Mazos que hay dentro de una carpeta, contando sus subcarpetas. */
export function decksIn<D extends Pick<Deck, 'folderId'>>(folders: Folder[], decks: D[], id: string): D[] {
  const ids = subtree(folders, id)
  return decks.filter((d) => d.folderId && ids.has(d.folderId))
}

/** Dónde está ahora un elemento. */
function parentOf(item: MoveItem, folders: Folder[], decks: Deck[]): string | undefined {
  return item.kind === 'deck' ? decks.find((d) => d.id === item.id)?.folderId : folders.find((f) => f.id === item.id)?.parentId
}

/** Si se puede soltar el elemento en la carpeta (`undefined` = inicio). Una carpeta no puede ir dentro de sí misma. */
export function canMove(item: MoveItem, target: string | undefined, folders: Folder[], decks: Deck[]): boolean {
  if (parentOf(item, folders, decks) === target) return false
  if (item.kind === 'folder' && target && subtree(folders, item.id).has(target)) return false
  return true
}

/** Mueve un mazo o una carpeta a otra carpeta (`undefined` = inicio). */
export async function moveItem(item: MoveItem, target: string | undefined): Promise<boolean> {
  const [folders, decks] = await Promise.all([db.folders.toArray(), db.decks.toArray()])
  if (!canMove(item, target, folders, decks)) return false
  if (item.kind === 'deck') await db.decks.update(item.id, { folderId: target })
  else await db.folders.update(item.id, { parentId: target })
  return true
}

export async function createFolder(name: string, parentId?: string): Promise<string> {
  const id = newId()
  await db.folders.add({ id, name, parentId, createdAt: Date.now() })
  return id
}

/** Borra la carpeta; lo que tenía dentro (mazos y subcarpetas) pasa a la carpeta de arriba. */
export async function deleteFolder(id: string): Promise<void> {
  await db.transaction('rw', db.folders, db.decks, async () => {
    const folder = await db.folders.get(id)
    if (!folder) return
    await db.decks.where('id').anyOf((await db.decks.toArray()).filter((d) => d.folderId === id).map((d) => d.id)).modify({ folderId: folder.parentId })
    await db.folders.where('parentId').equals(id).modify({ parentId: folder.parentId })
    await db.folders.delete(id)
  })
}
