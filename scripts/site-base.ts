/**
 * The folder a build is served from, for hosts that don't give the site a
 * domain of its own. The GitHub Pages backup lives at
 * cinderblock.github.io/awesomeled.xyz/, so CI builds that copy with
 * SITE_BASE=/awesomeled.xyz/. Unset means the root of the domain.
 */
export function siteBase(): string {
  const base = process.env.SITE_BASE;
  if (base === undefined) return '/';
  if (!/^\/([\w.-]+\/)+$/.test(base)) {
    throw new Error(`SITE_BASE must look like "/folder/", got "${base}"`);
  }
  return base;
}
