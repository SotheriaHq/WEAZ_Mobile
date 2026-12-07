export type FeedImageSourceTier = 'thumbnail' | 'preview' | 'detail';

type FeedImageSourcePolicyInput = {
  displayUrl?: string | null;
  previewUrl?: string | null;
  thumbnailUrl?: string | null;
};

export type FeedImageSourcePolicy = {
  initialUrl: string | null;
  initialTier: FeedImageSourceTier;
  detailUrl: string | null;
  placeholderUrl: string | null;
  hasDetailUpgrade: boolean;
};

const normalizeUrl = (value?: string | null) => {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized || null;
};

export function resolveFeedImageSourcePolicy({
  displayUrl,
  previewUrl,
  thumbnailUrl,
}: FeedImageSourcePolicyInput): FeedImageSourcePolicy {
  const detail = normalizeUrl(displayUrl);
  const preview = normalizeUrl(previewUrl);
  const thumbnail = normalizeUrl(thumbnailUrl);

  const initialUrl = detail ?? preview ?? thumbnail;
  const initialTier: FeedImageSourceTier = detail ? 'detail' : preview ? 'preview' : 'thumbnail';
  const detailUrl = initialUrl;

  const placeholderUrl =
    preview && preview !== initialUrl
      ? preview
      : thumbnail && thumbnail !== initialUrl
        ? thumbnail
        : null;

  return {
    initialUrl,
    initialTier,
    detailUrl,
    placeholderUrl,
    hasDetailUpgrade: false,
  };
}

export function buildFeedImageCacheKey({
  fileId,
  url,
  tier,
}: {
  fileId?: string | null;
  url: string;
  tier: FeedImageSourceTier;
}) {
  const normalizedFileId = typeof fileId === 'string' ? fileId.trim() : '';
  if (normalizedFileId) return `runway:${normalizedFileId}:${tier}`;

  try {
    const parsed = new URL(url);
    return `runway:${tier}:${parsed.origin}${parsed.pathname}`;
  } catch {
    return `runway:${tier}:${url}`;
  }
}

export function resolveFeedImagePrefetchTarget({
  displayUrl,
  previewUrl,
  thumbnailUrl,
  fileId,
}: FeedImageSourcePolicyInput & { fileId?: string | null }): { src: string | null; cacheKey: string | null } {
  const policy = resolveFeedImageSourcePolicy({ displayUrl, previewUrl, thumbnailUrl });
  const src = policy.initialUrl;
  const normalizedFileId = normalizeUrl(fileId);
  if (!src && !normalizedFileId) return { src: null, cacheKey: null };
  const cacheKey = buildFeedImageCacheKey({ fileId: normalizedFileId, url: src ?? '', tier: policy.initialTier });
  return { src, cacheKey };
}
