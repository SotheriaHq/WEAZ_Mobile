import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { CountryCode } from 'libphonenumber-js';

import { AppSelectSheet, type SelectSheetOption } from '@/components/ui/AppSelectSheet';
import { AppText } from '@/components/ui/AppText';
import { Input } from '@/components/ui/Input';
import { SelectField } from '@/components/forms/SelectField';
import {
  PHONE_COUNTRIES,
  checkPhoneCompleteness,
  formatAsYouType,
  getCountryInitials,
  getDialCode,
  getExampleNationalNumber,
  getPhoneCountry,
  splitE164,
} from '@/src/utils/phoneCountries';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';


export type PhoneNumberFieldProps = {
  label?: string;
  value: string;
  onChange: (e164OrPartial: string, isValid: boolean) => void;
  defaultCountry?: CountryCode;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
  variant?: 'default' | 'bare' | 'underline';
  testID?: string;
};

export function PhoneNumberField({
  label = 'Phone number',
  value,
  onChange,
  defaultCountry = 'NG',
  required = false,
  disabled = false,
  error,
  helperText,
  variant = 'default',
  testID,
}: PhoneNumberFieldProps) {
  const { theme } = useTheme();
  const initial = useMemo(
    () => splitE164(value, defaultCountry),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [iso2, setIso2] = useState<CountryCode>(initial.iso2);
  const [nationalNumber, setNationalNumber] = useState(initial.nationalNumber);
  const [touched, setTouched] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const nationalNumberRef = useRef(nationalNumber);
  nationalNumberRef.current = nationalNumber;

  useEffect(() => {
    if (!nationalNumberRef.current && defaultCountry && defaultCountry !== iso2) {
      setIso2(defaultCountry);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultCountry]);

  const completeness = useMemo(
    () => checkPhoneCompleteness(nationalNumber, iso2),
    [nationalNumber, iso2],
  );

  const emit = (nextNational: string, nextIso2: CountryCode) => {
    const result = checkPhoneCompleteness(nextNational, nextIso2);
    onChange(
      result.e164 ??
        (nextNational ? `${getDialCode(nextIso2)}${nextNational}` : ''),
      result.isValid,
    );
  };

  const countryOptions: SelectSheetOption[] = useMemo(
    () =>
      PHONE_COUNTRIES.map((country) => ({
        value: country.iso2,
        label: country.flag ? `${country.flag}  ${country.name}` : country.name,
        description: `${country.iso2} · +${country.callingCode}`,
      })),
    [],
  );

  const selected = getPhoneCountry(iso2);
  const placeholder = useMemo(
    () => getExampleNationalNumber(iso2) || 'Phone number',
    [iso2],
  );

  const showError = touched && !completeness.isEmpty && Boolean(completeness.error);
  const showRequired = touched && required && completeness.isEmpty;
  const visibleError = showError
    ? completeness.error
    : showRequired
      ? 'Phone number is required'
      : !touched
        ? error
        : undefined;

  return (
    <View>
      <View style={styles.row}>
        {/*
          The picker is the SMALLER of the two controls. The number is what
          someone actually types, so it gets the remaining width — the other way
          round leaves about 200px to type a phone number into.
        */}
        <SelectField
          label={label}
          hideLabel
          value={
            selected
              ? `${selected.flag ? `${selected.flag} ` : ''}${getCountryInitials(iso2)}`
              : getCountryInitials(iso2)
          }
          placeholder="Code"
          variant="default"
          compact
          disabled={disabled}
          onPress={() => setPickerOpen(true)}
          containerStyle={styles.picker}
          testID={testID ? `${testID}-country` : undefined}
        />

        <Input
          label={label}
          hideLabel
          required={required}
          value={formatAsYouType(nationalNumber, iso2)}
          placeholder={placeholder}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          editable={!disabled}
          leading={
            <View style={styles.dialCodeRow}>
              <AppText variant="bodyBold" tone="secondary" style={styles.dialCodeText}>
                {getDialCode(iso2)}
              </AppText>
              <View style={[styles.dialCodeDivider, { backgroundColor: theme.colors.border }]} />
            </View>
          }
          leadingWidth={Math.max(54, 16 + getDialCode(iso2).length * 10 + 14)}
          onChangeText={(next) => {
            const digits = next.replace(/[^0-9]/g, '');
            setNationalNumber(digits);
            setTouched(true);
            emit(digits, iso2);
          }}
          onBlur={() => setTouched(true)}
          containerStyle={styles.number}
          testID={testID}
        />
      </View>

      <View style={styles.feedbackRow}>
        {visibleError ? (
          <AppText variant="caption" tone="danger" accessibilityRole="alert">
            {visibleError}
          </AppText>
        ) : completeness.isValid ? (
          <AppText variant="caption" tone="success">
            Saved as {completeness.e164}
          </AppText>
        ) : helperText ? (
          <AppText variant="caption" tone="muted">
            {helperText}
          </AppText>
        ) : null}
      </View>

      {/*
        The divider under the pair, drawn once rather than by each control, so
        the code and the number read as one field in a `bare`/`underline` form
        instead of two adjacent ones.
      */}
      {variant === 'underline' ? (
        <View style={[styles.rule, { backgroundColor: theme.colors.border }]} />
      ) : null}

      <AppSelectSheet
        visible={pickerOpen}
        title="Country code"
        subtitle="Search by country, code or dial code"
        options={countryOptions}
        value={iso2}
        searchable
        searchPlaceholder="Search country or code"
        searchEmptyMessage="No country matches that."
        onChange={(next) => {
          const nextIso2 = next as CountryCode;
          setIso2(nextIso2);
          setTouched(true);
          emit(nationalNumber, nextIso2);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  picker: {
    width: 90,
    flexShrink: 0,
  },
  number: {
    flex: 1,
    minWidth: 0,
  },
  dialCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  dialCodeText: {
    fontFamily: tokens.fontFamily.semiBold,
  },
  dialCodeDivider: {
    width: StyleSheet.hairlineWidth,
    height: 20,
  },
  message: {
    marginTop: tokens.spacing.xs,
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    marginTop: tokens.spacing.xs,
  },
  feedbackRow: {
    minHeight: 20,
    marginTop: tokens.spacing.xs,
    justifyContent: 'center',
  },
});

export default PhoneNumberField;
