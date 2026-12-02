import packagesData from './packages.json';
import type { EffectPackage, PackageKind } from '../types/effects';

export const ALL_PACKAGES: EffectPackage[] = (packagesData as unknown as EffectPackage[])
  .slice()
  .sort((a, b) => a.order - b.order);

export const PACKAGES_BY_ID = new Map<string, EffectPackage>(
  ALL_PACKAGES.map((pkg) => [pkg.id, pkg]),
);

export const EFFECT_PACKAGES = ALL_PACKAGES.filter((p) => p.kind === 'effect');
export const FILTER_PACKAGES = ALL_PACKAGES.filter((p) => p.kind === 'filter');
export const TRANSITION_PACKAGES = ALL_PACKAGES.filter((p) => p.kind === 'transition');

export function getCategoriesForKind(kind: PackageKind): string[] {
  const seen = new Set<string>();
  const cats: string[] = [];
  for (const pkg of ALL_PACKAGES) {
    if (pkg.kind !== kind) continue;
    if (!seen.has(pkg.category)) {
      seen.add(pkg.category);
      cats.push(pkg.category);
    }
  }
  return cats;
}
