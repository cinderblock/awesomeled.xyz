import { describe, expect, test } from 'bun:test';
import { Linter } from 'eslint';
import * as yamlParser from 'yaml-eslint-parser';
// @ts-expect-error: the rules are plain JavaScript
import { noDoubledSpaces } from '../../eslint-rules/no-doubled-spaces.js';
// @ts-expect-error: the rules are plain JavaScript
import { terminology } from '../../eslint-rules/terminology.js';

const fix = (yaml: string) =>
  new Linter().verifyAndFix(
    yaml,
    [
      {
        files: ['**/*.yaml'],
        languageOptions: { parser: yamlParser },
        plugins: { local: { rules: { terminology, 'no-doubled-spaces': noDoubledSpaces } } },
        rules: { 'local/terminology': 'error', 'local/no-doubled-spaces': 'error' },
      },
    ],
    'entry.yaml'
  ).output;

describe('the YAML rules that rewrite text', () => {
  test('a term is corrected in every quoting style', () => {
    expect(fix('notes: Needs WiFi\n')).toBe('notes: Needs Wi-Fi\n');
    expect(fix("notes: 'Needs WiFi'\n")).toBe("notes: 'Needs Wi-Fi'\n");
    expect(fix('notes: "Needs WiFi"\n')).toBe('notes: "Needs Wi-Fi"\n');
  });

  test('quotation marks inside the value stay escaped', () => {
    expect(fix("notes: 'It''s a WiFi board'\n")).toBe("notes: 'It''s a Wi-Fi board'\n");
    expect(fix('notes: "A 5\\" WiFi board"\n')).toBe('notes: "A 5\\" Wi-Fi board"\n');
    expect(fix("notes: 'It''s  wide'\n")).toBe("notes: 'It''s wide'\n");
  });

  test('a source’s words in quotation marks are left as it wrote them', () => {
    for (const yaml of [
      "notes: '''Built-in WiFi''; in stock'\n",
      'notes: "\'Built-in WiFi\'"\n',
      'notes: \'Listed as "WiFi" on the page\'\n',
    ]) {
      expect(fix(yaml)).toBe(yaml);
    }
    // an apostrophe opens no quotation
    expect(fix('notes: "The maker\'s WiFi board isn\'t sold"\n')).toBe(
      'notes: "The maker\'s Wi-Fi board isn\'t sold"\n'
    );
  });

  test('addresses are left alone', () => {
    expect(fix('url: https://example.com/WiFi-board\n')).toBe(
      'url: https://example.com/WiFi-board\n'
    );
  });
});
