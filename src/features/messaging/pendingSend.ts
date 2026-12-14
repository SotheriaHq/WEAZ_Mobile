export type DraftAttachment = {
  localId: string;
  uri: string;
  name: string;
  mimeType: string;
  fileId: string | null;
};

type ComposerAttachment = DraftAttachment & { status: 'uploading' | 'ready' | 'error' };

export function composerHasSendableContent(text: string, attachmentCount: number): boolean {
  return text.trim().length > 0 || attachmentCount > 0;
}

export function attachmentsAwaitingUpload(entries: ComposerAttachment[]): DraftAttachment[] {
  return entries.map(({ localId, uri, name, mimeType, fileId, status }) => ({
    localId,
    uri,
    name,
    mimeType,
    fileId: status === 'ready' ? fileId : null,
  }));
}
