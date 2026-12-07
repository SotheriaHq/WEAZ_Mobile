import { useCallback, useEffect, useMemo, useState } from 'react';

import type { SelectSheetOption } from '@/components/ui/AppSelectSheet';
import {
  locationService,
  type CountryOption,
  type StateOption,
} from '@/src/services/locationService';
import { countryFlag } from '@/src/utils/countryFlag';


export type LocationCascadeValue = {
  country: string;
  state: string;
  city: string;
};

export type LocationCascade = {
  countryOptions: SelectSheetOption[];
  stateOptions: SelectSheetOption[];
  cityOptions: SelectSheetOption[];
  countryIso2: string | undefined;
  loading: boolean;
  error: string | null;
  reload: () => void;
};

function withCurrentValue(
  options: SelectSheetOption[],
  current: string,
): SelectSheetOption[] {
  const trimmed = current.trim();
  if (!trimmed) return options;
  if (options.some((option) => option.value === trimmed)) return options;
  return [{ value: trimmed, label: trimmed }, ...options];
}

export function useLocationCascade(value: LocationCascadeValue): LocationCascade {
  const country = value.country.trim();
  const state = value.state.trim();

  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [states, setStates] = useState<StateOption[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [countriesLoading, setCountriesLoading] = useState(true);
  const [statesLoading, setStatesLoading] = useState(false);
  const [citiesLoading, setCitiesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    let cancelled = false;
    setCountriesLoading(true);
    setError(null);
    void locationService.getCountries().then((next) => {
      if (cancelled) return;
      setCountries(next);
      if (next.length === 0) {
        setError('Country list is unavailable. Your saved location is kept.');
      }
      setCountriesLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const countryIso2 = useMemo(
    () =>
      countries.find(
        (entry) => entry.name.toLowerCase() === country.toLowerCase(),
      )?.iso2,
    [countries, country],
  );

  useEffect(() => {
    if (!country) {
      setStates([]);
      setCities([]);
      return;
    }
    let cancelled = false;
    setStatesLoading(true);
    void locationService.getStates(country, countryIso2).then((next) => {
      if (cancelled) return;
      setStates(next);
      setStatesLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [country, countryIso2, reloadToken]);

  useEffect(() => {
    if (!country || !state) {
      setCities([]);
      return;
    }
    let cancelled = false;
    setCitiesLoading(true);
    void locationService.getCities(country, state).then((next) => {
      if (cancelled) return;
      setCities(next);
      setCitiesLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [country, state, reloadToken]);

  const countryOptions = useMemo(
    () =>
      withCurrentValue(
        countries.map((entry) => {
          const flag = countryFlag(entry);
          return {
            value: entry.name,
            label: flag ? `${flag}  ${entry.name}` : entry.name,
          };
        }),
        country,
      ),
    [countries, country],
  );

  const stateOptions = useMemo(
    () =>
      withCurrentValue(
        states.map((entry) => ({ value: entry.name, label: entry.name })),
        state,
      ),
    [states, state],
  );

  const cityOptions = useMemo(
    () =>
      withCurrentValue(
        cities.map((entry) => ({ value: entry, label: entry })),
        value.city.trim(),
      ),
    [cities, value.city],
  );

  return {
    countryOptions,
    stateOptions,
    cityOptions,
    countryIso2,
    loading: countriesLoading || statesLoading || citiesLoading,
    error,
    reload,
  };
}

export default useLocationCascade;
