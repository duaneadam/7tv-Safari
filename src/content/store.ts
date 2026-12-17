import { computed, shallowRef, type ComputedRef, type ShallowRef } from 'vue';
import { buildCatalog, type Catalog } from '../domain/catalog';
import { buildSearchIndex, type SearchIndex } from '../domain/search';
import { createInitialState, reduceState, type AppEvent, type AppState } from '../domain/state';

export interface AppStore {
  readonly state: ShallowRef<AppState>;
  readonly catalog: ComputedRef<Catalog>;
  readonly searchIndex: ComputedRef<SearchIndex>;
  readonly catalogVersion: ShallowRef<number>;
  dispatch(event: AppEvent): void;
}

export function createAppStore(): AppStore {
  const state = shallowRef<AppState>(createInitialState());
  const catalogVersion = shallowRef<number>(0);

  const catalog = computed<Catalog>(() => buildCatalog(state.value));
  const searchIndex = computed<SearchIndex>(() => buildSearchIndex(catalog.value));

  function dispatch(event: AppEvent): void {
    const prev = state.value;
    const next = reduceState(prev, event);
    if (next !== prev) {
      state.value = next;
      catalogVersion.value += 1;
    }
  }

  return {
    state,
    catalog,
    searchIndex,
    catalogVersion,
    dispatch,
  };
}
