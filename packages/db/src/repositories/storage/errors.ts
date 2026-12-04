const messages = {
  merchant_not_found: "Storage file merchant does not exist",
  merchant_not_eligible: "Merchant cannot upload files",
  storage_file_not_found: "Storage file does not exist in this context",
  storage_file_not_pending: "Storage file is no longer pending",
} as const;

export class StorageFileError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "StorageFileError";
  }
}
