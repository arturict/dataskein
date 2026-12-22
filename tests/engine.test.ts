// @vitest-environment node
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as duckdb from '@duckdb/duckdb-wasm/blocking';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileRecipe } from '../src/lib/sql';
import { displayValue, normalizeRows } from '../src/lib/values';
import type { Dataset, FilterOperator } from '../src/types';

// These tests run against the real engine, because the values depend on how it encodes them.
const EVENTS: Dataset = {
  id: 'events',
  name: 'events.csv',
  registeredName: 'events.csv',
  tableName: 'events',
  kind: 'csv',
  size: 1,
  fingerprint: 'a'.repeat(64),
  rowCount: 3,
  rowCountExact: true,
  columns: [],
};

let connection: duckdb.DuckDBConnection;

beforeAll(async () => {
  const mainModule = createRequire(import.meta.url).resolve(
    '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm',
  );
  const database = await duckdb.createDuckDB(
    { mvp: { mainModule, mainWorker: '' } },
    new duckdb.VoidLogger(),
    duckdb.NODE_RUNTIME,
  );
  await database.instantiate(() => undefined);
  database.open({ maximumThreads: 1 });
  connection = database.connect();
  connection.query(`CREATE TABLE events AS SELECT * FROM (VALUES
    (1, DATE '2026-01-03', TIME '09:00:00', 'plain', 5),
    (2, DATE '2026-02-07', TIME '10:30:00', 'snake_case', 15),
    (3, DATE '9999-12-31', TIME '18:45:00', '50% off', 25)
  ) AS t(id, day, starts, label, amount)`);
}, 120_000);

afterAll(() => connection?.close());

function firstRow(sql: string) {
  return normalizeRows(connection.query(sql))[0]!;
}

function filteredIds(column: string, operator: FilterOperator, value: string) {
  const sql = compileRecipe(
    EVENTS,
    [EVENTS],
    [{ id: 'filter', type: 'filter', column, operator, value }],
  );
  return normalizeRows(connection.query(sql)).map((row) => row.id);
}

describe('bundled extensions', () => {
  it.each(['json', 'parquet'])('include the %s reader for this engine version', (name) => {
    const version = String(firstRow('SELECT version() AS version').version);
    expect(
      existsSync(`public/duckdb-extensions/${version}/wasm_mvp/${name}.duckdb_extension.wasm`),
    ).toBe(true);
  });
});

describe('values read from DuckDB', () => {
  it('keeps dates and timestamps exact at any distance from today', () => {
    expect(
      firstRow(`SELECT DATE '9999-12-31' AS far, DATE '1970-01-03' AS epoch,
        DATE '1900-01-01' AS early, TIMESTAMP '9999-12-31 08:15:00' AS far_time,
        TIMESTAMP_S '1970-01-03 00:00:01' AS seconds, TIMESTAMPTZ '2026-01-03 10:00:00+02' AS zoned`),
    ).toEqual({
      far: '9999-12-31',
      epoch: '1970-01-03',
      early: '1900-01-01',
      far_time: '9999-12-31T08:15:00.000Z',
      seconds: '1970-01-03T00:00:01.000Z',
      zoned: '2026-01-03T08:00:00.000Z',
    });
  });

  it('shows times as a clock instead of microseconds since midnight', () => {
    expect(firstRow("SELECT TIME '09:05:00' AS plain, TIME '10:30:15.25' AS exact")).toEqual({
      plain: '09:05:00',
      exact: '10:30:15.25',
    });
  });

  it('scales decimals and keeps integers beyond the safe range', () => {
    expect(
      firstRow(`SELECT 1.25::DECIMAL(5,2) AS price, -0.05::DECIMAL(5,2) AS negative,
        9007199254740993::BIGINT AS big, 42::BIGINT AS small`),
    ).toEqual({ price: '1.25', negative: '-0.05', big: '9007199254740993', small: 42 });
  });

  it('reads nested lists, structs, and maps as plain values', () => {
    const row = firstRow(`SELECT ['a', NULL, 'c'] AS tags, [1.25::DECIMAL(5,2)] AS prices,
      {'day': DATE '2026-01-03', 'items': [{'id': 7}]} AS nested, MAP {'x': 1.5::DECIMAL(3,1)} AS lookup`);
    expect(row).toEqual({
      tags: ['a', null, 'c'],
      prices: ['1.25'],
      nested: { day: '2026-01-03', items: [{ id: 7 }] },
      lookup: { x: '1.5' },
    });
    expect(displayValue(row.nested)).toBe('{"day":"2026-01-03","items":[{"id":7}]}');
  });

  it('displays missing values, text, and binary content', () => {
    const row = firstRow("SELECT NULL AS missing, 'text' AS label, '\\x00\\x01'::BLOB AS bytes");
    expect(Object.values(row).map(displayValue)).toEqual(['∅', 'text', '[2 bytes]']);
  });
});

describe('filters run by DuckDB', () => {
  it('compares dates, times, and numbers with the type of the column', () => {
    expect(filteredIds('day', 'greater_than', '2026-02-01')).toEqual([2, 3]);
    expect(filteredIds('starts', 'less_than', '10:00')).toEqual([1]);
    expect(filteredIds('amount', 'greater_than', '14.5')).toEqual([2, 3]);
  });

  it('treats wildcard characters in a search as ordinary text', () => {
    expect(filteredIds('label', 'contains', '_')).toEqual([2]);
    expect(filteredIds('label', 'contains', '50%')).toEqual([3]);
    expect(filteredIds('label', 'contains', 'AIN')).toEqual([1]);
  });
});
