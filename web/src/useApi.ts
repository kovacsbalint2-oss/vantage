import { useSyncExternalStore } from 'react';
import { api } from './api';
/** re-render on any data change */
export function useApi() {
  useSyncExternalStore(api.subscribe, api.snapshot);
  return api;
}
