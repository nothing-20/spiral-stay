export interface DocSnapshotLike {
  exists: boolean;
  id: string;
  data(): Record<string, unknown> | undefined;
}

export interface DocRefLike {
  id: string;
  path: string;
}

export interface CollectionRefLike {
  path: string;
}

export interface TransactionLike {
  get(ref: DocRefLike): Promise<DocSnapshotLike>;
  set(ref: DocRefLike, data: Record<string, unknown>, options?: { merge?: boolean }): void;
  update(ref: DocRefLike, data: Record<string, unknown>): void;
}

export interface FirestoreLike {
  doc(path: string): DocRefLike;
  collection(path: string): CollectionRefLike;
  getDoc(ref: DocRefLike): Promise<DocSnapshotLike>;
  queryCollection(
    collectionPath: string,
    filters?: Array<{ field: string; op: "==" | "in"; value: unknown }>
  ): Promise<DocSnapshotLike[]>;
  setDoc(ref: DocRefLike, data: Record<string, unknown>, options?: { merge?: boolean }): Promise<void>;
  updateDoc(ref: DocRefLike, data: Record<string, unknown>): Promise<void>;
  runTransaction<T>(fn: (tx: TransactionLike) => Promise<T>): Promise<T>;
}
