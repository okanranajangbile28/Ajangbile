import { Dispatch, SetStateAction, useState } from 'react';

const useLocalStorage = <T,>(
  key: string,
  defaultValue: T,
): [T, Dispatch<SetStateAction<T>>] => {
  const [localStorageValue, setLocalStorageValue] = useState<T>(() => {
    if (typeof window === 'undefined') return defaultValue;

    try {
      const value = window.localStorage.getItem(key);

      if (value !== null) return JSON.parse(value) as T;

      window.localStorage.setItem(key, JSON.stringify(defaultValue));
    } catch {
      // Keep the hook usable when browser storage is disabled or unavailable.
    }

    return defaultValue;
  });

  const setLocalStorageStateValue: Dispatch<SetStateAction<T>> = (valueOrFn) => {
    setLocalStorageValue((currentValue) => {
      const newValue =
        typeof valueOrFn === 'function'
          ? (valueOrFn as (previousValue: T) => T)(currentValue)
          : valueOrFn;

      try {
        if (typeof window !== 'undefined') {
          const serializedValue = JSON.stringify(newValue);
          if (serializedValue === undefined) {
            window.localStorage.removeItem(key);
          } else {
            window.localStorage.setItem(key, serializedValue);
          }
        }
      } catch {
        // The in-memory state still updates when browser storage is unavailable.
      }

      return newValue;
    });
  };

  return [localStorageValue, setLocalStorageStateValue];
};

export default useLocalStorage;
