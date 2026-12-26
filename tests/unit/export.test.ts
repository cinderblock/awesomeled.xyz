import { describe, expect, test } from 'bun:test';
import { csvZip, yamlZip } from '../../app/lib/database-zip.server';
import { buildMatrix, matrixToCSV, matrixToTSV } from '../../app/lib/export';
import { CATEGORIES, type BaseEntry } from '../../app/lib/types';

describe('CSV files', () => {
  const rows = [{ id: 'a', name: 'A', current: '15 µA' }] as unknown as BaseEntry[];
  const matrix = buildMatrix(rows, [
    { label: 'Name', text: (row) => row.name },
    { label: 'Quiescent current', text: (row) => String(row.current) },
  ]);

  test('start with a byte-order mark, so Excel reads them as UTF-8', () => {
    expect(matrixToCSV(matrix)).toBe('\uFEFFName,Quiescent current\nA,15 µA');
  });

  test('copied cells do not: it would land in the first one', () => {
    expect(matrixToTSV(matrix)).toBe('Name\tQuiescent current\nA\t15 µA');
  });
});

describe('the whole-database zips', () => {
  test('carry their license and say where they are from', async () => {
    for (const zip of [csvZip(), yamlZip()]) {
      expect(await zip.file('LICENSE')?.async('string')).toContain('Open Database License');
      const readme = await zip.file('README.txt')?.async('string');
      expect(readme).toContain('https://awesomeled.xyz');
      expect(readme).toContain('ODbL');
    }
  });

  test('hold every category, without the templates for new entries', async () => {
    const csv = Object.keys(csvZip().files);
    const yaml = Object.keys(yamlZip().files);
    for (const { id } of CATEGORIES) {
      expect(csv).toContain(`${id}.csv`);
      expect(yaml.filter((path) => path.startsWith(`${id}/`)).length).toBeGreaterThan(1);
    }
    expect(yaml.filter((path) => path.startsWith('protocols/')).length).toBeGreaterThan(1);
    expect(yaml.filter((path) => path.includes('_example'))).toEqual([]);
    expect(await csvZip().file('controllers.csv')?.async('string')).toStartWith('\uFEFF');
  });
});
