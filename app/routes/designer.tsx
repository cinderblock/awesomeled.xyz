import type { Route } from './+types/designer';
import { getRelationGraph, loadCategoryData } from '~/lib/data';
import { buildCatalog } from '~/lib/designer';
import type { BaseEntry } from '~/lib/types';
import { Designer } from '~/components/designer/Designer';
import { pageMeta } from '~/lib/meta';

export function meta(_args: Route.MetaArgs) {
  // Every design is a query string on this one page (canonical: /designer)
  return pageMeta({
    title: 'System Designer',
    description:
      'Design an addressable LED system: pick the parts, see what fits together, and get a power plan, a priced parts list, a diagram, and a link to share.',
    path: '/designer',
  });
}

// Categories the designer draws parts from
const PART_CATEGORIES = [
  'pixels',
  'pixel-ics',
  'controllers',
  'microboards',
  'level-converters',
  'connectors',
  'pattern-drivers',
  'adapters',
  'power-supplies',
  'fuses',
  'wire',
];

// Runs at prerender time: the page ships a slim catalog, not the database
export async function loader() {
  const db = new Map<string, BaseEntry[]>(
    PART_CATEGORIES.map((id) => [id, loadCategoryData(id)] as [string, BaseEntry[]])
  );
  return { catalog: buildCatalog(db, getRelationGraph()) };
}

// The catalog is the same for every design: a changed query string (an
// example link, back/forward) must not fetch it again
export function shouldRevalidate() {
  return false;
}

export default function DesignerPage({ loaderData }: Route.ComponentProps) {
  return <Designer catalog={loaderData.catalog} />;
}
