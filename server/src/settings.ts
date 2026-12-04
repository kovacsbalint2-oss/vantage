import type { DesignSystem, OnePagerTemplate } from '@vantage/shared';
import type { Store } from './store.js';

/** typed access to the two records of the settings collection */
export const designSystem = (store: Store) => store.get('settings', 'design') as DesignSystem | undefined;
export const onePagerTemplate = (store: Store) => store.get('settings', 'onepager') as OnePagerTemplate | undefined;
