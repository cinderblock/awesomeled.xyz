import { getReviewEvents, loadCategoryData, loadProtocols } from '~/lib/data';
import { feedDays, feedXml, type FeedPage } from '~/lib/feed';
import { entrySourcePath } from '~/lib/site';
import { CATEGORIES } from '~/lib/types';

// /feed.xml: entries added and reviewed, by the day, for feed readers
export async function loader() {
  const pages = new Map<string, FeedPage>();
  const add = (folder: string, id: string, page: FeedPage) =>
    pages.set(entrySourcePath(folder, id), page);

  for (const { id, name } of loadProtocols()) {
    add('protocols', id, { name, path: `/protocols/${id}`, section: 'Protocols' });
  }
  for (const category of CATEGORIES) {
    for (const { id, name } of loadCategoryData(category.id)) {
      add(category.id, id, { name, path: `${category.path}/${id}`, section: category.name });
    }
  }

  return new Response(feedXml(feedDays(getReviewEvents(), pages)), {
    headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' },
  });
}
