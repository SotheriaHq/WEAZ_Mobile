
let revision = 0;

export const markClipsChanged = (): void => {
  revision += 1;
};

export const getClipRevision = (): number => revision;
