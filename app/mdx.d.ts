declare module '*.mdx' {
  import type { ComponentProps, ComponentType, ReactNode } from 'react';

  const MDXComponent: ComponentType<{
    /** What to draw in place of a plain HTML element */
    components?: { a?: ComponentType<ComponentProps<'a'>> };
  }>;
  export default MDXComponent;
  export const lead: ReactNode;
}
