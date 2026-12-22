import type { ReactNode } from 'react';

interface ExtProps {
  href: string;
  children: ReactNode;
}

/**
 * A link to another site, for MDX pages whose URL comes from a constant.
 * Markdown links can't hold an expression; rehype-external-links gives the
 * ones with a literal URL the same attributes.
 */
export function Ext({ href, children }: ExtProps) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
