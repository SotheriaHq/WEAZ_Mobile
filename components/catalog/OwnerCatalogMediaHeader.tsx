import { useScopedMediaPicker } from '@/src/hooks/useScopedMediaPicker';
import { compressPickedImage } from '@/src/utils/imageCompression';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { type View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { BrandProfileHeader, type BrandHeaderContactItem, type BrandHeaderStat } from '@/components/catalog/BrandProfileHeader';
import type { ProfileBadgeModel } from '@/components/catalog/ProfileBadge';
import { brandApi, type BrandProfileDto } from '@/src/api/BrandApi';
import { getActiveBrandId } from '@/src/auth/brandAccess';
import { useAuth } from '@/src/auth/AuthContext';
import { useResolvedImageUri } from '@/src/hooks/useResolvedImageUri';
import { queryKeys } from '@/src/query/queryKeys';
import { useToast } from '@/src/toast/ToastContext';
import { createUnviewedProfilePhotoViewState } from '@/src/types/profilePhoto';
import { resolveBannerImageSource, resolveProfileImageSource } from '@/src/utils/profileImage';
import {
  MOBILE_UPLOAD_POLICIES,
  getMobileUploadValidationMessage,
  assertValidPickedUploadAsset,
} from '@/src/utils/uploadValidation';

type OwnerCatalogMediaHeaderProps = {
  profile: BrandProfileDto | null;
  isLoading?: boolean;
  onEditProfile?: () => void;
  onCreate?: () => void;
  createAnchorRef?: React.RefObject<View | null>;
  onShare?: () => void;
  onOpenMenu?: (event?: any) => void;
  menuAnchorRef?: React.RefObject<View | null>;
  qrTargetUrl?: string | null;
  onOpenQr?: () => void;
  onBack?: () => void;
  onSearch?: () => void;
  onViewAvatar?: () => void;
  stats?: BrandHeaderStat[];
  contactItems?: BrandHeaderContactItem[];
  badges?: ProfileBadgeModel[];
  onNotifications?: () => void;
  unreadNotificationCount?: number;
};

type PendingMediaState = {
  scope: string;
  src: string;
  fileId?: string | null;
};

export const OwnerCatalogMediaHeader = React.memo(function OwnerCatalogMediaHeader({
  profile,
  isLoading = false,
  onEditProfile,
  onCreate,
  createAnchorRef,
  onShare,
  onOpenMenu,
  menuAnchorRef,
  qrTargetUrl,
  onOpenQr,
  onBack,
  onSearch,
  onViewAvatar,
  stats = [],
  contactItems = [],
  badges = [],
  onNotifications,
  unreadNotificationCount,
}: OwnerCatalogMediaHeaderProps) {
  const { user, status, updateUser } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const activeSubject = getActiveBrandId(user) ?? user?.id ?? null;
  const scopeMatches = status==='authenticated' && Boolean(user?.id && profile?.id && (profile.id===user.id || profile.id===activeSubject));
  const mediaScope = JSON.stringify([user?.id??null,activeSubject,profile?.id??null]);
  const [avatarLoading, setAvatarLoading] = useState(false);
  const [bannerLoading, setBannerLoading] = useState(false);
  const [pendingAvatar, setPendingAvatar] = useState<PendingMediaState | null>(null);
  const [pendingBanner, setPendingBanner] = useState<PendingMediaState | null>(null);

  const activePendingAvatar = pendingAvatar?.scope===mediaScope ? pendingAvatar : null;
  const activePendingBanner = pendingBanner?.scope===mediaScope ? pendingBanner : null;

  useEffect(() => {
    setPendingAvatar(null);
    setPendingBanner(null);
    setAvatarLoading(false);
    setBannerLoading(false);
  }, [mediaScope]);

  const baseAvatar = useMemo(
    () =>
      resolveProfileImageSource({
        profileImage: profile?.profileImage ?? profile?.logoImage ?? user?.profileImage ?? null,
        profileImageId: profile?.profileImageId ?? profile?.logoImageId ?? user?.profileImageId ?? null,
        profileImageFile: profile?.profileImageFile ?? profile?.logoImageMeta ?? user?.profileImageFile ?? null,
        logoImage: profile?.logoImage ?? null,
        logoImageId: profile?.logoImageId ?? null,
        logoImageMeta: profile?.logoImageMeta ?? null,
        avatarUrl: profile?.logoImage ?? profile?.profileImage ?? user?.profileImage ?? null,
      }),
    [profile, user],
  );

  const avatarUri = useResolvedImageUri({
    src: activePendingAvatar?.src ?? baseAvatar.src,
    fileId: activePendingAvatar ? activePendingAvatar.fileId : baseAvatar.fileId,
  });

  const baseBanner = useMemo(
    () =>
      resolveBannerImageSource({
        bannerImage: profile?.bannerImage ?? user?.bannerImage ?? null,
        bannerImageId: profile?.bannerImageId ?? user?.bannerImageId ?? null,
        bannerImageFile: profile?.bannerImageMeta ?? user?.bannerImageFile ?? null,
      }),
    [profile?.bannerImage, profile?.bannerImageId, profile?.bannerImageMeta, user?.bannerImage, user?.bannerImageFile, user?.bannerImageId],
  );

  const bannerUri = useResolvedImageUri({
    src: activePendingBanner?.src ?? baseBanner.src,
    fileId: activePendingBanner ? activePendingBanner.fileId : baseBanner.fileId,
  });

  const brandName =
    profile?.brandFullName?.trim() ||
    user?.brandFullName?.trim() ||
    profile?.username?.trim() ||
    user?.username?.trim() ||
    'Your Brand';
  const username = profile?.username?.trim() || user?.username?.trim() || undefined;
  const location =
    profile?.location?.trim() ||
    [profile?.brandCity, profile?.brandState, profile?.brandCountry]
      .map((part) => (typeof part === 'string' ? part.trim() : ''))
      .filter(Boolean)
      .join(', ') ||
    undefined;

  const { pick: pickAvatar } = useScopedMediaPicker({ actorId: user?.id, flowId: 'catalog-header-avatar', subjectId: profile?.id ?? user?.id });

  const handleEditAvatar = useCallback(async () => {
    const result = await pickAvatar({ source: 'library', options: {
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
        base64: false,
    } });
    if (result.status !== 'success' || !result.assets[0]?.uri) return;

    try {

      const raw = result.assets[0];
      const asset = await compressPickedImage(raw.uri, raw.width, raw.height, raw.fileName,
        'profileImage', { mimeType: raw.mimeType, fileSize: raw.fileSize });
      if (!result.isCurrent()) return;
      try {
        assertValidPickedUploadAsset(
          {
            uri: asset.uri,
            fileName: asset.fileName,
            mimeType: asset.mimeType ?? 'image/jpeg',
            fileSize: asset.fileSize,
          },
          MOBILE_UPLOAD_POLICIES.profileImage,
        );
      } catch (validationError) {
        toast.error(getMobileUploadValidationMessage(validationError));
        return;
      }

      setPendingAvatar({ scope:mediaScope, src: asset.uri, fileId: null });
      setAvatarLoading(true);

      const uploaded = await brandApi.uploadAvatar(asset.uri, asset.mimeType || 'image/jpeg');
      if (!result.isCurrent()) return;
      if (!uploaded) {
        throw new Error('Avatar upload did not return a file.');
      }

      setPendingAvatar({ scope:mediaScope, src: uploaded.url, fileId: uploaded.id });
      const nextProfilePhotoUpdatedAt = new Date().toISOString();
      const profileId = profile?.id ?? user?.id ?? null;
      const nextProfilePhotoViewState = profileId
        ? createUnviewedProfilePhotoViewState(
            profileId,
            nextProfilePhotoUpdatedAt,
          )
        : null;
      updateUser({
        profileImage: uploaded.url,
        profileImageId: uploaded.id,
        profileImageFile: { id: uploaded.id, url: uploaded.url, s3Url: uploaded.url },
        profilePhotoUpdatedAt: nextProfilePhotoUpdatedAt,
      }, 'catalog/OwnerCatalogMediaHeader');
      if (profileId) {
        brandApi.invalidateBrandProfileCache(profileId);
        queryClient.setQueryData(queryKeys.brand.profile(profileId), (current: BrandProfileDto | null | undefined) => {
          if (!current) return current;
          return {
            ...current,
            profileImage: uploaded.url,
            profileImageId: uploaded.id,
            profileImageFile: { id: uploaded.id, url: uploaded.url, s3Url: uploaded.url },
            logoImage: uploaded.url,
            logoImageId: uploaded.id,
            logoImageMeta: { fileId: uploaded.id, id: uploaded.id, url: uploaded.url, s3Url: uploaded.url },
            profilePhotoUpdatedAt: nextProfilePhotoUpdatedAt,
            profilePhotoViewState: nextProfilePhotoViewState,
          };
        });
        void queryClient.invalidateQueries({ queryKey: queryKeys.brand.profile(profileId) });
      }
      toast.success('Profile photo updated');
    } catch (error) {
      if (!result.isCurrent()) return;
      console.error('Avatar upload error:', error);
      setPendingAvatar(null);
      toast.error('Failed to upload avatar. Please try again.');
    } finally {
      if (result.isCurrent()) setAvatarLoading(false);
    }
  }, [profile?.id, queryClient, toast, updateUser, user?.id, pickAvatar, mediaScope]);

  const { pick: pickBanner } = useScopedMediaPicker({ actorId: user?.id, flowId: 'catalog-header-banner', subjectId: profile?.id ?? user?.id });

  const handleEditBanner = useCallback(async () => {
    const result = await pickBanner({ source: 'library', options: {
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 1,
        base64: false,
    } });
    if (result.status !== 'success' || !result.assets[0]?.uri) return;

    try {

      const raw = result.assets[0];
      const asset = await compressPickedImage(raw.uri, raw.width, raw.height, raw.fileName,
        'bannerImage', { mimeType: raw.mimeType, fileSize: raw.fileSize });
      if (!result.isCurrent()) return;
      try {
        assertValidPickedUploadAsset(
          {
            uri: asset.uri,
            fileName: asset.fileName,
            mimeType: asset.mimeType ?? 'image/jpeg',
            fileSize: asset.fileSize,
          },
          MOBILE_UPLOAD_POLICIES.bannerImage,
        );
      } catch (validationError) {
        toast.error(getMobileUploadValidationMessage(validationError));
        return;
      }

      setPendingBanner({ scope:mediaScope, src: asset.uri, fileId: null });
      setBannerLoading(true);

      const uploaded = await brandApi.uploadBanner(asset.uri, asset.mimeType || 'image/jpeg');
      if (!result.isCurrent()) return;
      if (!uploaded) {
        throw new Error('Banner upload did not return a file.');
      }

      setPendingBanner({ scope:mediaScope, src: uploaded.url, fileId: uploaded.id });
      updateUser({
        bannerImage: uploaded.url,
        bannerImageId: uploaded.id,
        bannerImageFile: { id: uploaded.id, url: uploaded.url, s3Url: uploaded.url },
      }, 'catalog/OwnerCatalogMediaHeader');
      const profileId = profile?.id ?? user?.id ?? null;
      if (profileId) {
        brandApi.invalidateBrandProfileCache(profileId);
        queryClient.setQueryData(queryKeys.brand.profile(profileId), (current: BrandProfileDto | null | undefined) => {
          if (!current) return current;
          return {
            ...current,
            bannerImage: uploaded.url,
            bannerImageId: uploaded.id,
            bannerImageMeta: { fileId: uploaded.id, id: uploaded.id, url: uploaded.url, s3Url: uploaded.url },
          };
        });
        void queryClient.invalidateQueries({ queryKey: queryKeys.brand.profile(profileId) });
      }
      toast.success('Banner image updated');
    } catch (error) {
      if (!result.isCurrent()) return;
      console.error('Banner upload error:', error);
      setPendingBanner(null);
      toast.error('Failed to upload banner. Please try again.');
    } finally {
      if (result.isCurrent()) setBannerLoading(false);
    }
  }, [profile?.id, queryClient, toast, updateUser, user?.id, pickBanner, mediaScope]);

  return (
    <BrandProfileHeader
      brandName={brandName}
      username={username}
      location={location}
      description={profile?.brandDescription ?? null}
      contactItems={contactItems}
      tags={profile?.brandTags || []}
      stats={stats}
      badges={badges}
      avatarUrl={avatarUri ?? undefined}
      avatarFileId={(activePendingAvatar ? activePendingAvatar.fileId : baseAvatar.fileId) ?? undefined}
      ownerMediaScope={scopeMatches && user?.id && activeSubject ? {actorId:user.id,subjectId:activeSubject,workspaceId:getActiveBrandId(user)} : null}
      profilePhotoViewState={profile?.profilePhotoViewState ?? null}
      bannerUrl={bannerUri ?? undefined}
      bannerFileId={(activePendingBanner ? activePendingBanner.fileId : baseBanner.fileId) ?? undefined}
      isOwner
      isLoading={isLoading}
      avatarLoading={avatarLoading}
      bannerLoading={bannerLoading}
      onEditAvatar={handleEditAvatar}
      onEditBanner={handleEditBanner}
      onEditProfile={onEditProfile}
      onCreate={onCreate}
      createAnchorRef={createAnchorRef}
      onShare={onShare}
      onOpenMenu={onOpenMenu}
      menuAnchorRef={menuAnchorRef}
      qrTargetUrl={qrTargetUrl}
      onOpenQr={onOpenQr}
      onBack={onBack}
      onSearch={onSearch}
      onViewAvatar={onViewAvatar}
      onNotifications={onNotifications}
      unreadNotificationCount={unreadNotificationCount}
    />
  );
});

export default OwnerCatalogMediaHeader;
