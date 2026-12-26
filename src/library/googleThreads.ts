import {
  GoogleError,
  type GoogleClient,
  type GoogleComment,
} from './googleClient.ts';
import { googleErrors } from './messages.en-US.ts';

type Client = Pick<
  GoogleClient,
  | 'comments'
  | 'createComment'
  | 'insertComment'
  | 'reply'
  | 'setResolved'
  | 'editComment'
  | 'deleteComment'
>;
type Target = { thread: string; reply?: string };
export type CommentDraft = { text: string } & (
  | {
      kind: 'create';
      quote?: string;
      anchor?: {
        revision: string;
        range: Parameters<Client['insertComment']>[2];
      };
    }
  | { kind: 'reply'; thread: string }
  | ({ kind: 'edit' } & Target)
);
type Command =
  | CommentDraft
  | ({ kind: 'delete' } & Target)
  | { kind: 'resolve'; thread: string; resolved: boolean };
type State = {
  threads?: GoogleComment[];
  draft?: CommentDraft;
  readingError?: string;
  writingError?: string;
  posting?: boolean;
};

function problem(error: unknown) {
  return error instanceof GoogleError
    ? error.message
    : googleErrors.unavailable;
}

// One store per open file. Closing the panel keeps a reply in progress.
// A read that started before a mutation must never roll the result back.
export class GoogleThreads {
  #client: Client;
  #id: string;
  #state: State = {};
  #generation = 0;
  #reading = false;
  #retryAt = 0;
  #anchorsChanged?: () => void;
  #listeners = new Set<() => void>();
  constructor(client: Client, id: string, anchorsChanged?: () => void) {
    this.#client = client;
    this.#id = id;
    this.#anchorsChanged = anchorsChanged;
  }
  snapshot = () => this.#state;
  subscribe = (notify: () => void) => {
    this.#listeners.add(notify);
    return () => {
      this.#listeners.delete(notify);
    };
  };
  #set(update: Partial<State>) {
    this.#state = { ...this.#state, ...update };
    for (const notify of this.#listeners) notify();
  }

  compose(draft?: CommentDraft) {
    if (!this.#state.posting) this.#set({ draft, writingError: undefined });
  }

  async refresh(force = false) {
    if (
      !this.#id ||
      this.#state.posting ||
      this.#reading ||
      (!force && Date.now() < this.#retryAt)
    )
      return;
    this.#reading = true;
    const generation = this.#generation;
    try {
      const threads = await this.#client.comments(this.#id);
      if (generation !== this.#generation) return;
      this.#retryAt = 0;
      const previous = this.#state.threads;
      if (
        this.#state.readingError ||
        JSON.stringify(threads) !== JSON.stringify(previous)
      ) {
        this.#set({ threads, readingError: undefined });
        if (previous) {
          const open = (list: GoogleComment[]) =>
            list
              .filter((t) => !t.resolved)
              .map((t) => t.id)
              .sort();
          if (JSON.stringify(open(previous)) !== JSON.stringify(open(threads)))
            this.#anchorsChanged?.();
        }
      }
    } catch (error) {
      if (generation !== this.#generation) return;
      const limited = error instanceof GoogleError && error.code === 'limit';
      this.#retryAt = Date.now() + (limited ? 60000 : 5000);
      this.#set({
        readingError: problem(error),
        ...(error instanceof GoogleError &&
        ['missing', 'denied'].includes(error.code)
          ? { threads: undefined }
          : {}),
      });
    } finally {
      if (generation === this.#generation) this.#reading = false;
    }
  }

  async #write(command: Command) {
    const client = this.#client;
    const id = this.#id;
    if (command.kind === 'create') {
      const { anchor, text, quote } = command;
      if (anchor)
        return client.insertComment(id, anchor.revision, anchor.range, text);
      return (await client.createComment(id, text, quote)).id;
    }
    const thread = this.#state.threads?.find(
      (item) => item.id === command.thread
    );
    if (!thread) throw new GoogleError('missing');
    if (command.kind === 'reply') {
      await client.reply(id, thread.id, command.text);
    } else if (command.kind === 'resolve') {
      if (thread.resolved !== command.resolved)
        await client.setResolved(id, thread.id, command.resolved);
    } else {
      const post = command.reply
        ? thread.replies.find((r) => r.id === command.reply)
        : thread;
      if (!post?.mine) throw new GoogleError('denied');
      if (command.kind === 'edit')
        await client.editComment(id, thread.id, command.text, command.reply);
      else await client.deleteComment(id, thread.id, command.reply);
    }
    return thread.id;
  }

  async post(command: Command) {
    if (!this.#id || this.#state.posting) return;
    this.#generation++;
    this.#reading = false;
    this.#set({ posting: true, writingError: undefined });
    try {
      const id = await this.#write(command);
      this.#set({ posting: false, draft: undefined });
      // A committed write is never retried on a failed readback.
      void this.refresh(true);
      return id;
    } catch (error) {
      this.#set({ posting: false, writingError: problem(error) });
    }
  }
}
