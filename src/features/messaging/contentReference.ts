
export type MessageContentKind = 'DESIGN' | 'PRODUCT';

export type MessageContentReference = {
  kind: MessageContentKind;
  id: string;
  title?: string | null;
  coverUrl?: string | null;
  coverFileId?: string | null;
};

const clean = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

export const CONTENT_REF_PARAM_KEYS = [
  'refKind',
  'refId',
  'refTitle',
  'refCoverUrl',
  'refCoverFileId',
] as const;

export function contentReferenceToParams(
  reference: MessageContentReference | null | undefined,
): Record<string, string> {
  if (!reference?.id) return {};
  const params: Record<string, string> = {
    refKind: reference.kind,
    refId: reference.id,
  };
  if (clean(reference.title)) params.refTitle = clean(reference.title);
  if (clean(reference.coverUrl)) params.refCoverUrl = clean(reference.coverUrl);
  if (clean(reference.coverFileId)) {
    params.refCoverFileId = clean(reference.coverFileId);
  }
  return params;
}

const firstParam = (value: string | string[] | undefined): string =>
  clean(Array.isArray(value) ? value[0] : value);

export function contentReferenceFromParams(params: {
  refKind?: string | string[];
  refId?: string | string[];
  refTitle?: string | string[];
  refCoverUrl?: string | string[];
  refCoverFileId?: string | string[];
}): MessageContentReference | null {
  const id = firstParam(params.refId);
  const kind = firstParam(params.refKind).toUpperCase();
  if (!id || (kind !== 'DESIGN' && kind !== 'PRODUCT')) return null;

  return {
    kind: kind as MessageContentKind,
    id,
    title: firstParam(params.refTitle) || null,
    coverUrl: firstParam(params.refCoverUrl) || null,
    coverFileId: firstParam(params.refCoverFileId) || null,
  };
}

export function contentReferenceToSendFields(
  reference: MessageContentReference | null | undefined,
): Record<string, string> {
  if (!reference?.id) return {};
  const prefix = reference.kind === 'PRODUCT' ? 'contextProduct' : 'contextDesign';
  const fields: Record<string, string> = { [`${prefix}Id`]: reference.id };
  if (clean(reference.title)) fields[`${prefix}Title`] = clean(reference.title);
  if (clean(reference.coverFileId)) {
    fields[`${prefix}CoverFileId`] = clean(reference.coverFileId);
  }
  if (clean(reference.coverUrl)) {
    fields[`${prefix}CoverUrl`] = clean(reference.coverUrl);
  }
  return fields;
}

export function contentReferenceFromMetadata(
  metadata: Record<string, unknown> | null | undefined,
): MessageContentReference | null {
  if (!metadata) return null;

  const productId = clean(metadata.contextProductId);
  if (productId) {
    return {
      kind: 'PRODUCT',
      id: productId,
      title: clean(metadata.contextProductTitle) || null,
      coverUrl: clean(metadata.contextProductCoverUrl) || null,
      coverFileId: clean(metadata.contextProductCoverFileId) || null,
    };
  }

  const designId = clean(metadata.contextDesignId);
  const designTitle = clean(metadata.contextDesignTitle);
  if (!designId && !designTitle) return null;

  return {
    kind: 'DESIGN',
    id: designId,
    title: designTitle || null,
    coverUrl: clean(metadata.contextDesignCoverUrl) || null,
    coverFileId: clean(metadata.contextDesignCoverFileId) || null,
  };
}

export function contentReferenceRoute(
  reference: MessageContentReference | null | undefined,
): { pathname: string; params: Record<string, string> } | null {
  if (!reference?.id) return null;

  if (reference.kind === 'PRODUCT') {
    return {
      pathname: '/products/[productId]',
      params: { productId: reference.id },
    };
  }

  return {
    pathname: '/market-viewer',
    params: { sourceType: 'DESIGN', sourceId: reference.id },
  };
}

export function contentReferenceLabel(
  reference: MessageContentReference,
): string {
  return (
    clean(reference.title) ||
    (reference.kind === 'PRODUCT' ? 'Product' : 'Design')
  );
}
