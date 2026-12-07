import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const countries = new Set(
  JSON.parse(
    readFileSync(new URL('./countries.json', import.meta.url), 'utf8'),
  ),
);
const pools = JSON.parse(
  readFileSync(
    new URL('../shared/topic-categories.json', import.meta.url),
    'utf8',
  ),
);
const categories = new Set([
  'World history',
  'Indian history',
  'Science and discoveries',
  'Technology',
  'Inventions',
  'Business and brands',
  'Sports',
  'Cricket',
  'Cinema',
  'Music',
  'Pop culture',
  'Space exploration',
  'Art and literature',
  'Geography and exploration',
  'Internet history',
  'Everyday objects',
  'Food and beverages',
]);

/** Keep the catalog checker independent of the server and browser bundles. */
export function validateEvents(records, minimumVerified = 300) {
  if (!Array.isArray(records)) return ['The file must contain a JSON array.'];
  const ids = new Set();
  const titles = new Set();
  const verifiedYears = new Set();
  const errors = [];
  let verified = 0;
  for (const [index, row] of records.entries()) {
    const issue = (message) =>
      errors.push(`Row ${index + 1} (${row?.id ?? '?'}) — ${message}`);
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      issue('Expected an event object.');
      continue;
    }
    for (const key of [
      'id',
      'title',
      'category',
      'difficulty',
      'region',
      'fact',
      'sourceUrl',
      'verificationStatus',
    ]) {
      if (typeof row[key] !== 'string' || !row[key].trim())
        issue(`Missing or invalid ${key}.`);
    }
    if (!/^[a-z0-9_-]+$/i.test(row.id ?? ''))
      issue('ID must use letters, numbers, hyphens or underscores.');
    if (ids.has(row.id)) issue('Duplicate event ID.');
    ids.add(row.id);
    const title = String(row.title)
      .normalize('NFKC')
      .toLocaleLowerCase('en')
      .trim()
      .replace(/\s+/g, ' ');
    if (titles.has(title)) issue('Duplicate event title.');
    titles.add(title);
    if (
      !Number.isInteger(row.year) ||
      row.year === 0 ||
      row.year > new Date().getUTCFullYear()
    )
      issue('Expected an integer historical year, excluding zero.');
    if (row.date != null) {
      const parsed = new Date(String(row.date) + 'T00:00:00.000Z');
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        !Number.isFinite(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== row.date ||
        parsed.getUTCFullYear() !== row.year
      ) {
        issue(
          'Optional exact date must be an actual ISO date matching the event year.',
        );
      }
    }
    if (
      typeof row.fact === 'string' &&
      row.fact.trim().split(/\s+/u).length > 20
    )
      issue('Reveal facts must be 20 words or fewer.');
    if (![1, 2, 3].includes(row.familiarity))
      issue('Familiarity must be 1, 2 or 3.');
    if (!countries.has(row.region))
      issue('Unknown country or noncanonical country name.');
    if (!categories.has(row.category)) issue('Unsupported category.');
    if (!['easy', 'medium', 'hard'].includes(row.difficulty))
      issue('Unsupported difficulty.');
    if (!['pending', 'verified'].includes(row.verificationStatus))
      issue('Unsupported verification status.');
    if (
      !URL.canParse(row.sourceUrl) ||
      !['http:', 'https:'].includes(new URL(row.sourceUrl).protocol)
    )
      issue('Expected a source URL.');
    if (row.verificationStatus === 'verified') {
      verified++;
      verifiedYears.add(row.year);
    }
  }
  if (verified < minimumVerified)
    errors.push(
      `Only ${verified} verified records. At least ${minimumVerified} required.`,
    );
  if (verifiedYears.size < 4)
    errors.push('Need four distinct verified years for a round.');
  if (minimumVerified >= 300)
    for (const [topic, fields] of Object.entries(pools)) {
      for (const india of [true, false]) {
        const eligible = records.filter(
          (r) =>
            r?.verificationStatus === 'verified' &&
            (r.region === 'India') === india &&
            fields.includes(r.category),
        );
        if (
          eligible.length < 40 ||
          new Set(eligible.map((r) => r.year)).size < 20
        )
          errors.push(
            (india ? 'India' : 'World') +
              ' ' +
              topic +
              ' needs 40 verified cards and 20 distinct years.',
          );
      }
    }
  return errors;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const file =
      process.argv[2] ??
      process.env.EVENTS_PATH ??
      new URL('../server/data/events.json', import.meta.url);
    const rows = JSON.parse(readFileSync(file, 'utf8'));
    const problems = validateEvents(
      rows,
      process.argv[2] || process.env.EVENTS_PATH ? 300 : 4,
    );
    if (problems.length) throw new Error(problems.join('\n'));
    const verified = rows.filter(
      (row) => row.verificationStatus === 'verified',
    ).length;
    console.log(
      `Event bank validated. ${verified} verified, ${rows.length - verified} pending, ${rows.length} total.`,
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
