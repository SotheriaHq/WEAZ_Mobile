import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { AppText } from '@/components/ui/AppText';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import TagsApi, { type TagSuggestion } from '@/src/api/TagsApi';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import {
  isValidTagValue,
  normalizeTagList,
  normalizeTagValue,
  TAG_MAX_LENGTH,
  TAG_MIN_LENGTH,
} from '@/src/utils/tagNormalization';

export type SelectSheetOption = {
  value: string;
  label: string;
  disabled?: boolean;
  description?: string;
  pending?: boolean;
};

type BaseProps = {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: SelectSheetOption[];
  onClose: () => void;
  loading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  emptyMessage?: string;
};

type SingleProps = BaseProps & {
  value: string | null;
  onChange: (value: string) => void;
  /**
   * Filter box above the list. Off by default, so every existing caller is
   * unchanged.
   *
   * Turn it on for lists a thumb cannot reasonably reach the end of — the
   * country picker is 245 rows, and scrolling to "Nigeria" past two hundred
   * cards is not a picker, it is a punishment. A short curated list (business
   * type, sort order) is better WITHOUT it: a search box over six options adds
   * a keyboard and a step to a decision that was one tap.
   */
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Shown when the filter matches nothing, as opposed to an empty list. */
  searchEmptyMessage?: string;
};

type MultiProps = BaseProps & {
  values: string[];
  onChange: (values: string[]) => void;
  maxSelected?: number;
  popularLabel?: string;
  searchInputLabel?: string;
  searchPlaceholder?: string;
  searchEmptyMessage?: string;
  customInputLabel?: string;
  customPlaceholder?: string;
  doneLabel?: string;
};

function AnimatedOptionCard({
  option,
  selected,
  onPress,
}: {
  option: SelectSheetOption;
  selected: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      disabled={option.disabled}
      onPress={onPress}
      onPressIn={() => {
        scale.value = withSpring(0.97, { stiffness: 300, damping: 20 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { stiffness: 300, damping: 20 });
      }}
    >
      <Animated.View
        style={[
          styles.optionCard,
          animatedStyle,
          {
            backgroundColor: 'transparent',
            borderColor: 'transparent',
            borderWidth: 0,
          },
          option.disabled && styles.optionDisabled,
        ]}
      >
        <LiquidGlassFill
          glassRole={selected ? 'brandSoft' : option.pending ? 'warningSoft' : 'control'}
          borderRadius={tokens.radius.lg}
        />
        {/*
          One row per option, always. A label that breaks — "Women's tops &" on
          one line and "dresses" on the next — reads as two options. It shrinks
          to fit (down to 80%) before it would wrap. The selected marker is a
          tick rather than the word "Selected", which took a fifth of the row and
          was the main reason labels ran out of room.
        */}
        <View style={styles.optionCopy}>
          <AppText
            variant="bodyBold"
            tone={selected ? 'primary' : option.pending ? 'warning' : 'default'}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            {option.label}
          </AppText>
          {option.description ? (
            <AppText variant="captionRegular" tone="muted" numberOfLines={2}>
              {option.description}
            </AppText>
          ) : null}
        </View>
        {selected || option.pending ? (
          <AppText
            variant="bodyBold"
            tone={selected ? 'primary' : 'warning'}
            accessibilityLabel={selected ? 'Selected' : 'Pending review'}
          >
            {selected ? '✓' : '⏳'}
          </AppText>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

export function AppSelectSheet({
  visible,
  title,
  subtitle,
  options,
  value,
  onChange,
  onClose,
  loading,
  errorMessage,
  emptyMessage = 'No options available.',
  searchable = false,
  searchPlaceholder = 'Search…',
  searchEmptyMessage = 'Nothing matches that.',
}: SingleProps) {
  const pendingValueRef = useRef<string | null>(null);
  /** The option just tapped, highlighted while the sheet slides away. */
  const [pickedValue, setPickedValue] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (visible) {
      pendingValueRef.current = null;
      setPickedValue(null);
      // Cleared on OPEN rather than on close: clearing on close re-renders the
      // list to its full length during the exit animation, which is visible.
      setQuery('');
    }
  }, [visible]);

  /*
    Matches the label AND the value. The country picker's label carries a flag
    emoji and its value is the bare name, so a reader typing "nigeria" has to
    match through whichever of the two the caller chose to make searchable —
    and neither is reliably the other.
  */
  const visibleOptions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!searchable || !needle) return options;
    return options.filter(
      (option) =>
        option.label.toLowerCase().includes(needle) ||
        option.value.toLowerCase().includes(needle) ||
        (option.description ?? '').toLowerCase().includes(needle),
    );
  }, [options, query, searchable]);

  return (
    <AppBottomSheet
      visible={visible}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      onDismiss={() => {
        const nextValue = pendingValueRef.current;
        pendingValueRef.current = null;
        if (nextValue !== null) onChange(nextValue);
      }}
      keyboardBehavior="none"
    >
      {searchable ? (
        <Input
          label={searchPlaceholder}
          hideLabel
          value={query}
          onChangeText={setQuery}
          placeholder={searchPlaceholder}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          containerStyle={styles.searchField}
        />
      ) : null}
      <SelectSheetState
        loading={loading}
        errorMessage={errorMessage}
        empty={visibleOptions.length === 0}
        emptyMessage={
          query.trim() && options.length > 0 ? searchEmptyMessage : emptyMessage
        }
      />
      <View style={styles.optionWrapSingle}>
        {visibleOptions.map((option) => (
          <AnimatedOptionCard
            key={option.value}
            option={option}
            selected={option.value === (pickedValue ?? value)}
            onPress={() => {
              if (option.disabled) return;
              /*
                Highlight now, commit after the sheet has gone.

                Committing on tap re-rendered the whole form behind the sheet
                while the sheet was still animating out — new value, new layout,
                sometimes a new dependent list (pick a country, the state list
                reloads) — and that work landed on the same frames as the close.
                That is the stutter on every selector. The value now lands in
                `onDismiss`, once the slide has finished.

                This was once immediate because a cancelled close animation could
                skip `finishDismiss`, stranding the value. The sheet now always
                runs `finishDismiss` (on the slide's completion, with a timed
                fallback), so the deferred commit always arrives.
              */
              setPickedValue(option.value);
              pendingValueRef.current = option.value;
              onClose();
            }}
          />
        ))}
      </View>
    </AppBottomSheet>
  );
}

export function AppMultiSelectSheet({
  visible,
  title,
  subtitle,
  options,
  values,
  onChange,
  onClose,
  loading,
  errorMessage,
  onRetry,
  emptyMessage = 'No options available.',
  maxSelected,
  popularLabel = 'Popular Tags:',
  searchInputLabel = 'Search tags',
  searchPlaceholder = 'Search or create a tag...',
  searchEmptyMessage = 'No suggestions found. Type a tag and tap Add.',
  customInputLabel = 'Custom tag',
  customPlaceholder = 'Add custom tag',
  doneLabel = 'Done',
}: MultiProps) {
  const [draft, setDraft] = useState<string[]>(values);
  const [customTag, setCustomTag] = useState('');
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<TagSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [focusedInput, setFocusedInput] = useState<'search' | 'custom' | null>(
    null,
  );
  const { height: windowHeight } = useWindowDimensions();
  /**
   * How much of the sheet the tag list may claim.
   *
   * The catalogue is 20 tags. The whole point of a fixed, curated list that
   * short is that the user can see all of it and pick — so the cap has to be
   * generous enough to render the full set on a normal phone (20 chips wrap to
   * roughly seven rows) rather than showing four rows and leaving the rest
   * below a fold with nothing to indicate it exists. That was the "user does
   * not see all the available tags" report, and raising the flat 280 to a
   * window-relative cap is the fix; the sheet itself is capped at 88% of the
   * screen, so this claims spare room without pushing the search field,
   * selected chips or Add row off screen. The list collapses again while an
   * input is focused so the keyboard never buries the Add row.
   */
  const tagListMaxHeight = focusedInput
    ? 200
    : Math.max(360, Math.round(windowHeight * 0.5));
  const [retainedOptions, setRetainedOptions] = useState<SelectSheetOption[]>([]);
  const selectedSet = useMemo(() => new Set(draft.map(normalizeTagValue)), [draft]);

  useEffect(() => {
    if (visible) {
      const normalizedValues = normalizeTagList(values, maxSelected ?? 10);
      setDraft(normalizedValues);
      setCustomTag('');
      setSearchText('');
      setSearchResults([]);
      setIsSearching(false);
      setFocusedInput(null);
      setRetainedOptions((current) => normalizedValues.map((value) =>
        current.find((option) => option.value === value) ?? { value, label: `#${value}`, pending: true },
      ));
    }
  }, [maxSelected, values, visible]);

  useEffect(() => {
    const trimmed = searchText.trim();
    if (!trimmed) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    let active = true;
    const timeout = setTimeout(async () => {
      try {
        const results = await TagsApi.searchTags(trimmed, 20);
        if (active) setSearchResults(results);
      } catch {
        if (active) setSearchResults([]);
      } finally {
        if (active) setIsSearching(false);
      }
    }, 300);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [searchText]);

  const toggle = (option: SelectSheetOption) => {
    const normalized = normalizeTagValue(option.value);
    if (!normalized || (!selectedSet.has(normalized) && typeof maxSelected === 'number' && draft.length >= maxSelected)) return;
    setDraft((current) => {
      if (current.includes(normalized)) {
        return current.filter((entry) => entry !== normalized);
      }
      if (typeof maxSelected === 'number' && current.length >= maxSelected) {
        return current;
      }
      return [...current, normalized];
    });
    if (!selectedSet.has(normalized) && !options.some((entry) => normalizeTagValue(entry.value) === normalized)) {
      setRetainedOptions((current) => current.some((entry) => entry.value === normalized)
        ? current
        : [...current, { ...option, value: normalized }]);
    }
  };

  const displayedOptions = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    const matched = (option: SelectSheetOption) => !query
      || option.label.toLowerCase().includes(query)
      || option.value.toLowerCase().includes(query);
    const suggestions: SelectSheetOption[] = query ? searchResults.map((option) => ({
      value: option.name,
      label: `#${normalizeTagValue(option.name)}`,
      pending: option.status === 'PENDING',
    })) : [];
    const seen = new Set<string>();
    return [...options, ...suggestions, ...retainedOptions].flatMap((option) => {
      const value = normalizeTagValue(option.value);
      if (!value || seen.has(value) || !matched(option)) return [];
      seen.add(value);
      return [{ ...option, value }];
    });
  }, [searchText, searchResults, options, retainedOptions]);

  const addCustomTag = () => {
    const normalized = normalizeTagValue(customTag);
    if (!isValidTagValue(normalized) || draft.includes(normalized) || (typeof maxSelected === 'number' && draft.length >= maxSelected)) {
      return;
    }
    setDraft((current) => [...current, normalized]);
    const knownOption = options.find((option) => normalizeTagValue(option.value) === normalized);
    const knownSearchResult = searchResults.find((result) => normalizeTagValue(result.name) === normalized);
    const isKnownApprovedTag = Boolean(knownOption && !knownOption.pending) || knownSearchResult?.status === 'APPROVED';
    setRetainedOptions((current) => current.some((entry) => entry.value === normalized)
      ? current
      : [...current, { value: normalized, label: `#${normalized}`, pending: !isKnownApprovedTag }]);
    setCustomTag('');
  };

  const normalizedCustomTag = normalizeTagValue(customTag);
  const customTagIsDuplicate = draft.includes(normalizedCustomTag);
  const customTagError =
    customTag.trim() && !isValidTagValue(normalizedCustomTag)
      ? `Use at least ${TAG_MIN_LENGTH} letters or numbers.`
      : customTagIsDuplicate
        ? 'This hashtag is already selected.'
        : undefined;

  return (
    <AppBottomSheet
      visible={visible}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      /*
        Closing SAVES, however the sheet was closed.

        Committing only via Done meant a swipe-down — the natural way to put a
        bottom sheet away — silently threw the selection out. Every tap in here
        is already an explicit choice reflected in the UI; there is nothing for
        a second confirmation to protect, and no Cancel affordance was ever
        offered to imply otherwise. `onDismiss` fires after the close animation
        and reads the live `draft` through a ref, so this is the same commit
        Done performed, just no longer conditional on which exit was used.
      */
      onDismiss={() => {
        onChange(normalizeTagList(draft, maxSelected ?? 10));
      }}
      onDone={onClose}
      scrollable={false}
      doneLabel={doneLabel}
      keyboardBehavior="auto"
      keyboardActive={focusedInput !== null}
      headerMeta={
        typeof maxSelected === 'number'
          ? `${draft.length}/${maxSelected}`
          : `${draft.length} selected`
      }
    >
      <SelectSheetState
        loading={(loading || isSearching) && displayedOptions.length === 0}
        errorMessage={errorMessage}
        onRetry={onRetry}
        empty={displayedOptions.length === 0}
        emptyMessage={searchText.trim() ? searchEmptyMessage : emptyMessage}
      />
      <Input
        label={searchInputLabel}
        hideLabel
        value={searchText}
        onChangeText={setSearchText}
        placeholder={searchPlaceholder}
        containerStyle={styles.searchInput}
        onFocus={() => setFocusedInput('search')}
        onBlur={() =>
          setFocusedInput((current) => (current === 'search' ? null : current))
        }
      />

      <ScrollView
        style={[styles.scrollArea, { maxHeight: tagListMaxHeight }]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      >
        {!searchText.trim() && options.length > 0 ? (
          <AppText variant="bodyBold" style={styles.sectionTitle}>
            {popularLabel}
          </AppText>
        ) : null}
        <View style={styles.optionWrap}>
          {displayedOptions.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              selected={selectedSet.has(option.value)}
              pending={option.pending}
              disabled={option.disabled && !selectedSet.has(option.value)}
              onPress={() => toggle(option)}
            />
          ))}
        </View>
      </ScrollView>
      <View style={styles.customTagRow}>
        <Input
          label={customInputLabel}
          hideLabel
          value={customTag}
          onChangeText={setCustomTag}
          placeholder={customPlaceholder}
          containerStyle={styles.customTagInput}
          maxLength={TAG_MAX_LENGTH}
          error={customTagError}
          onFocus={() => setFocusedInput('custom')}
          onBlur={() =>
            setFocusedInput((current) =>
              current === 'custom' ? null : current,
            )
          }
        />
        <Button
          title="Add"
          variant="neutralOutline"
          size="sm"
          disabled={
            !isValidTagValue(normalizedCustomTag) ||
            customTagIsDuplicate ||
            (typeof maxSelected === 'number' && draft.length >= maxSelected)
          }
          onPress={addCustomTag}
          style={styles.addButton}
        />
      </View>
    </AppBottomSheet>
  );
}

function SelectSheetState({
  loading,
  errorMessage,
  onRetry,
  empty,
  emptyMessage,
}: {
  loading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  empty: boolean;
  emptyMessage: string;
}) {
  if (loading)
    return (
      <AppText variant="body" tone="muted">
        Loading options...
      </AppText>
    );
  if (errorMessage) {
    return (
      <View style={styles.stateBlock}>
        <AppText variant="body" tone="danger">
          {errorMessage}
        </AppText>
        {onRetry ? (
          <Button
            title="Retry"
            size="sm"
            variant="neutralOutline"
            onPress={onRetry}
          />
        ) : null}
      </View>
    );
  }
  if (empty)
    return (
      <AppText variant="body" tone="muted">
        {emptyMessage}
      </AppText>
    );
  return null;
}

const styles = StyleSheet.create({
  searchField: {
    marginBottom: tokens.spacing.md,
  },
  optionWrapSingle: {
    gap: tokens.spacing.sm,
  },
  optionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  stateBlock: {
    alignItems: 'flex-start',
    gap: tokens.spacing.sm,
  },
  optionCopy: {
    flex: 1,
    minWidth: 0,
    gap: tokens.spacing.xs,
  },
  optionCard: {
    overflow: 'hidden',
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    borderWidth: 0,
    borderRadius: tokens.radius.lg,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
  },
  optionDisabled: {
    opacity: 0.5,
  },
  searchInput: {
    marginBottom: tokens.spacing.sm,
  },
  sectionTitle: {
    marginBottom: tokens.spacing.sm,
  },
  customTagRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
    alignItems: 'flex-end',
    marginTop: tokens.spacing.md,
  },
  customTagInput: {
    flex: 1,
  },
  addButton: {
    height: 52,
  },
  scrollArea: {
    flexShrink: 1,
    // Bounded height so the tag list always scrolls when tags overflow instead of
    // relying on flex propagation through the sheet (which left it unscrollable on
    // Android). The cap itself is computed per render from the window height —
    // see `tagListMaxHeight`; the parent sheet still owns layout.
    marginTop: tokens.spacing.sm,
  },
  scrollContent: {
    paddingBottom: tokens.spacing.xs,
  },
});

export default AppSelectSheet;
