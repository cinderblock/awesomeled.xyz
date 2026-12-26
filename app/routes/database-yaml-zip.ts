import { yamlZip, zipResponse } from '~/lib/database-zip.server';

export async function loader() {
  return zipResponse(yamlZip(), 'database.yaml.zip');
}
