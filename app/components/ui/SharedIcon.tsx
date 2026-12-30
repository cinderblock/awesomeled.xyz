import {
  Cpu,
  ExternalLink,
  FileText,
  Network,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react';

/**
 * The icons a table repeats in every row. Drawn once per page and shown by
 * reference: the controllers table alone had 300 copies of the network icon,
 * eight elements each, for a phone to read, build, and check.
 */
const SHARED = {
  cpu: Cpu,
  'external-link': ExternalLink,
  'file-text': FileText,
  network: Network,
  sliders: SlidersHorizontal,
} satisfies Record<string, LucideIcon>;

type SharedIconName = keyof typeof SHARED;

/** The drawings themselves. Layout has them on every page. */
export function SharedIconDrawings() {
  return (
    <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden="true">
      {Object.entries(SHARED).map(([name, Icon]) => (
        <symbol key={name} id={`icon-${name}`} viewBox="0 0 24 24">
          <Icon />
        </symbol>
      ))}
    </svg>
  );
}

function sharedIcon(name: SharedIconName) {
  return function SharedIcon({ size = 24 }: { size?: number }) {
    return (
      <svg width={size} height={size} aria-hidden="true">
        <use href={`#icon-${name}`} />
      </svg>
    );
  };
}

export const CpuIcon = sharedIcon('cpu');
export const ExternalLinkIcon = sharedIcon('external-link');
export const FileTextIcon = sharedIcon('file-text');
export const NetworkIcon = sharedIcon('network');
export const SlidersIcon = sharedIcon('sliders');
