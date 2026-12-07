type NestedStackState = {
  key?: string;
  index?: number;
  routes?: ReadonlyArray<{ name?: string; key?: string; params?: Record<string, unknown> }>;
};

type IslandTabNavigation = {
  getState: () => {
    index?: number;
    routes: ReadonlyArray<{
      name: string;
      state?: NestedStackState;
    }>;
  };
  dispatch: (action: {
    type: string;
    target?: string;
    payload?: { name: string; merge?: boolean; params?: Record<string, unknown> };
  }) => void;
};

let navigation: IslandTabNavigation | null = null;

export function registerIslandTabNavigation(next: IslandTabNavigation | null) {
  navigation = next;
}

export function isIslandTabAtRoot(tabName: string): boolean {
  const state = navigation?.getState();
  if (!state || typeof state.index !== 'number') return false;
  const route = state.routes[state.index];
  if (route?.name !== tabName) return false;
  if (tabName === 'me') return true;
  const nested = route.state;
  return nested?.routes?.[nested.index ?? 0]?.name === 'index';
}

export function jumpToIslandTabRoot(tabName: string): boolean {
  const current = navigation;
  const state = current?.getState();
  if (!current || !state || !state.routes.some((entry) => entry.name === tabName)) {
    return false;
  }
  const nested = state.routes.find((entry) => entry.name === tabName)?.state;
  const existingRoot = nested?.routes?.find((entry) => entry.name === 'index');
  const params = nested ? {
    state: {
      ...nested,
      stale: true,
      index: 0,
      routes: [existingRoot ? {
        ...existingRoot,
        params: existingRoot.params ? { ...existingRoot.params, brandId: undefined } : undefined,
      } : { name: 'index' }],
      preloadedRoutes: [],
    },
  } : { screen: 'index', initial: false };
  current.dispatch({ type: 'JUMP_TO', payload: { name: tabName, params: tabName === 'me' ? undefined : params } });
  return true;
}

export function popIslandTabStackToRoot(tabName: string): boolean {
  const current = navigation;
  const state = current?.getState();
  if (!current || !state) return false;
  const route = state.routes.find((entry) => entry.name === tabName);
  const nested = route?.state;
  const routes = nested?.routes;
  if (!nested?.key || !routes || routes.length === 0) return false;
  const index = typeof nested.index === 'number' ? nested.index : 0;
  if (index === 0 && routes[0]?.name === 'index') return false;
  current.dispatch({
    type: 'POP_TO',
    target: nested.key,
    payload: { name: 'index', merge: false },
  });
  return true;
}
