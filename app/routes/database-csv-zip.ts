import { csvZip, zipResponse } from '~/lib/database-zip.server';

export async function loader() {
  return zipResponse(csvZip(), 'database.csv.zip');
}
