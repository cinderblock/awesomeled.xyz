import type { ComponentProps } from 'react';
import { Link } from 'react-router';
import { withBase } from '~/lib/base';

/**
 * A link written in Markdown (app/content/*.mdx). Pages of the site open
 * without a reload; files and other sites are the browser's to open.
 */
export function SiteLink({ href = '', ...props }: ComponentProps<'a'>) {
  if (!href.startsWith('/')) return <a href={href} {...props} />;
  if (/\.\w+$/.test(href)) return <a href={withBase(href)} {...props} />;
  return <Link to={href} {...props} />;
}
