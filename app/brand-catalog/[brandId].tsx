import React from 'react';
import CatalogScreen from '@/app/(tabs)/catalog/index';

// A detail-origin visitor lives on the root stack, above the actual product.
// Never synthesize a return route from params or persisted navigation state.
export default function BrandCatalogDetailRoute() {
  return <CatalogScreen standaloneVisitor />;
}
