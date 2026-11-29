// In-memory comment threads for one mission. Docs keeps them on its backend
// (DocsThreadStore); the game only needs them for the length of a mission.
import { DefaultThreadStoreAuth, ThreadStore } from '@blocknote/core/comments';
import type { CommentData, ThreadData } from '@blocknote/core/comments';

export const ME = 'me';
export const CAMILLE = 'camille';

let seq = 0;
const id = (p: string) => `${p}-${Date.now().toString(36)}-${++seq}`;
export const textBody = (text: string) => [{
  id: id('b'), type: 'paragraph',
  props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
  content: [{ type: 'text', text, styles: {} }], children: [],
}];
export const bodyText = (body: any): string =>
  Array.isArray(body) ? body.map((b) => (Array.isArray(b.content) ? b.content.map((c: any) => c.text ?? '').join('') : '')).join('\n') : '';

export class LocalThreadStore extends ThreadStore {
  private threads = new Map<string, ThreadData>();
  private subs = new Set<(t: Map<string, ThreadData>) => void>();
  public addThreadToDocument = undefined;

  constructor() { super(new DefaultThreadStoreAuth(ME, 'editor')); }

  private emit() { const snap = new Map(this.threads); this.subs.forEach((cb) => cb(snap)); }
  private comment(userId: string, body: any): CommentData {
    const now = new Date();
    return { type: 'comment', id: id('c'), userId, createdAt: now, updatedAt: now, reactions: [], metadata: {}, body };
  }
  private put(t: ThreadData) { this.threads.set(t.id, { ...t, updatedAt: new Date() }); this.emit(); }

  /** Adds a thread written by someone else, for missions that start with one. */
  seed(author: string, text: string): ThreadData {
    const now = new Date();
    const t: ThreadData = { type: 'thread', id: id('t'), createdAt: now, updatedAt: now, comments: [this.comment(author, textBody(text))], resolved: false, metadata: {} };
    this.threads.set(t.id, t); this.emit();
    return t;
  }

  createThread = async (o: { initialComment: { body: any; metadata?: any }; metadata?: any }) => {
    const now = new Date();
    const t: ThreadData = { type: 'thread', id: id('t'), createdAt: now, updatedAt: now, comments: [this.comment(ME, o.initialComment.body)], resolved: false, metadata: o.metadata ?? {} };
    this.put(t);
    return t;
  };
  addComment = async (o: { comment: { body: any; metadata?: any }; threadId: string }) => {
    const t = this.getThread(o.threadId);
    const c = this.comment(ME, o.comment.body);
    this.put({ ...t, comments: [...t.comments, c] });
    return c;
  };
  updateComment = async (o: { comment: { body: any }; threadId: string; commentId: string }) => {
    const t = this.getThread(o.threadId);
    this.put({ ...t, comments: t.comments.map((c) => (c.id === o.commentId ? { ...c, body: o.comment.body, updatedAt: new Date() } as CommentData : c)) });
  };
  deleteComment = async (o: { threadId: string; commentId: string }) => {
    const t = this.getThread(o.threadId);
    this.put({ ...t, comments: t.comments.map((c) => (c.id === o.commentId ? { ...c, body: undefined, deletedAt: new Date() } as CommentData : c)) });
  };
  deleteThread = async (o: { threadId: string }) => { const t = this.getThread(o.threadId); this.put({ ...t, deletedAt: new Date() }); };
  resolveThread = async (o: { threadId: string }) => { const t = this.getThread(o.threadId); this.put({ ...t, resolved: true, resolvedBy: ME, resolvedUpdatedAt: new Date() }); };
  unresolveThread = async (o: { threadId: string }) => { const t = this.getThread(o.threadId); this.put({ ...t, resolved: false, resolvedUpdatedAt: new Date() }); };
  addReaction = async (o: { threadId: string; commentId: string; emoji: string }) => {
    const t = this.getThread(o.threadId);
    this.put({ ...t, comments: t.comments.map((c) => (c.id !== o.commentId ? c : { ...c, reactions: [...c.reactions, { emoji: o.emoji, createdAt: new Date(), userIds: [ME] }] })) });
  };
  deleteReaction = async (o: { threadId: string; commentId: string; emoji: string }) => {
    const t = this.getThread(o.threadId);
    this.put({ ...t, comments: t.comments.map((c) => (c.id !== o.commentId ? c : { ...c, reactions: c.reactions.filter((r) => r.emoji !== o.emoji) })) });
  };
  getThread(threadId: string): ThreadData {
    const t = this.threads.get(threadId);
    if (!t) throw new Error('Thread not found');
    return t;
  }
  getThreads() { return new Map(this.threads); }
  subscribe(cb: (t: Map<string, ThreadData>) => void) { this.subs.add(cb); return () => { this.subs.delete(cb); }; }
}

// Simple initial avatars as SVG data URIs, so nothing is fetched.
export function avatar(name: string, color: string) {
  const letter = (name.trim()[0] || '?').toUpperCase().replace(/[<&>"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="32" fill="${color}"/><text x="32" y="42" font-family="sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
