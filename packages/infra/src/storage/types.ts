export interface StoredObjectMetadata {
  key: string;
  contentType: string;
  sizeBytes: number;
  etag: string;
}

export interface StoredObject extends StoredObjectMetadata {
  body: AsyncIterable<Uint8Array>;
}

export interface SignedStorageRequest {
  url: string;
  method: "GET" | "PUT";
  headers: Record<string, string>;
  expiresAt: Date;
}

export interface ObjectStorage {
  put(input: {
    key: string;
    body: Uint8Array;
    contentType: string;
    signal?: AbortSignal;
  }): Promise<StoredObjectMetadata>;

  get(input: { key: string; signal?: AbortSignal }): Promise<StoredObject | null>;

  head(input: { key: string; signal?: AbortSignal }): Promise<StoredObjectMetadata | null>;

  delete(input: { key: string; signal?: AbortSignal }): Promise<void>;

  signUpload(input: {
    key: string;
    contentType: string;
    expiresInSeconds: number;
  }): Promise<SignedStorageRequest>;

  signDownload(input: { key: string; expiresInSeconds: number }): Promise<SignedStorageRequest>;

  close(): void;
}
