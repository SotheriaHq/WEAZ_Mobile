export const PERSON_NAME_MIN_LENGTH = 2;
export const PERSON_NAME_MAX_LENGTH = 50;

const PERSON_NAME_PATTERN = /^[a-zA-Z\s-]+$/;

export type PersonNameLabel = 'First name' | 'Last name';

export function getPersonNameError(label: PersonNameLabel, value: string): string | null {
  const name = value.trim();
  if (!name) return `${label} is required`;
  if (!PERSON_NAME_PATTERN.test(name)) {
    return `${label} can only contain letters, spaces, or hyphens`;
  }
  if (name.length < PERSON_NAME_MIN_LENGTH) {
    return `${label} must be at least ${PERSON_NAME_MIN_LENGTH} characters`;
  }
  if (name.length > PERSON_NAME_MAX_LENGTH) {
    return `${label} must be ${PERSON_NAME_MAX_LENGTH} characters or fewer`;
  }
  return null;
}

export function getChangedPersonNameError(
  label: PersonNameLabel,
  value: string,
  savedValue: string,
): string | null {
  return value.trim() === savedValue.trim() ? null : getPersonNameError(label, value);
}
