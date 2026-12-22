import type { QueryRow } from '../types';

/** The part of an Apache Arrow data type that is needed to turn its values into plain ones. */
export interface ArrowTypeLike {
  scale?: unknown;
  children?: readonly { type: ArrowTypeLike }[] | null;
  toString(): string;
}

export interface ArrowTableLike {
  schema: { fields: readonly { type: ArrowTypeLike }[] };
  toArray(): unknown[];
}

const ARROW_BIG_NUMBER = Symbol.for('isArrowBigNum');
const MICROSECONDS_PER_SECOND = 1_000_000n;

function scaledDecimal(rawValue: string, scale: number): string {
  if (scale <= 0) {
    return rawValue;
  }
  const negative = rawValue.startsWith('-');
  const digits = (negative ? rawValue.slice(1) : rawValue).padStart(scale + 1, '0');
  const whole = digits.slice(0, -scale);
  const fraction = digits.slice(-scale);
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

/** Arrow returns every date and timestamp as epoch milliseconds, whatever the stored unit is. */
function isoDate(milliseconds: number, dateOnly: boolean): string {
  const date = new Date(milliseconds);
  if (Number.isNaN(date.getTime())) {
    return String(milliseconds);
  }
  const iso = date.toISOString();
  return dateOnly ? iso.slice(0, iso.indexOf('T')) : iso;
}

/** DuckDB returns TIME values as microseconds since midnight. */
function timeOfDay(microseconds: bigint): string {
  const seconds = microseconds / MICROSECONDS_PER_SECOND;
  const fraction = microseconds % MICROSECONDS_PER_SECOND;
  const clock = [seconds / 3600n, (seconds / 60n) % 60n, seconds % 60n]
    .map((part) => part.toString().padStart(2, '0'))
    .join(':');
  return fraction === 0n
    ? clock
    : `${clock}.${fraction.toString().padStart(6, '0').replace(/0+$/, '')}`;
}

export function normalizeValue(value: unknown, type?: ArrowTypeLike): unknown {
  const typeName = type?.toString() ?? '';
  if (typeof value === 'number' && /^(Date|Timestamp)/.test(typeName)) {
    return isoDate(value, typeName.startsWith('Date'));
  }
  if (typeof value === 'bigint') {
    if (typeName === 'Time64<MICROSECOND>') {
      return timeOfDay(value);
    }
    const asNumber = Number(value);
    return Number.isSafeInteger(asNumber) ? asNumber : value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (value instanceof Uint8Array) {
    return `[${value.byteLength} bytes]`;
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  if ((value as Record<PropertyKey, unknown>)[ARROW_BIG_NUMBER]) {
    const rawValue = (value as { [Symbol.toPrimitive](hint: 'string'): string })[
      Symbol.toPrimitive
    ]('string');
    return typeof type?.scale === 'number' && typeName.startsWith('Decimal')
      ? scaledDecimal(rawValue, type.scale)
      : rawValue;
  }

  // Arrow lists are iterable vectors. Structs and maps iterate as key-value pairs.
  if (Array.isArray(value) || typeName.startsWith('List') || typeName.startsWith('FixedSizeList')) {
    const itemType = type?.children?.[0]?.type;
    return Array.from(value as Iterable<unknown>, (item) => normalizeValue(item, itemType));
  }
  if (typeName.startsWith('Struct')) {
    return namedValues(value as Iterable<[unknown, unknown]>, type?.children ?? []);
  }
  if (typeName.startsWith('Map')) {
    const valueType = type?.children?.[0]?.type.children?.[1]?.type;
    return Object.fromEntries(
      Array.from(value as Iterable<[unknown, unknown]>, ([key, nested]) => [
        String(key),
        normalizeValue(nested, valueType),
      ]),
    );
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, nested]) => [key, normalizeValue(nested)]),
  );
}

function namedValues(
  pairs: Iterable<[unknown, unknown]>,
  fields: readonly { type: ArrowTypeLike }[],
): QueryRow {
  return Object.fromEntries(
    Array.from(pairs, ([name, value], index) => [
      String(name),
      normalizeValue(value, fields[index]?.type),
    ]),
  );
}

export function normalizeRows(table: ArrowTableLike): QueryRow[] {
  return table
    .toArray()
    .map((row) => namedValues(row as Iterable<[unknown, unknown]>, table.schema.fields));
}

export function displayValue(value: unknown): string {
  if (value == null) {
    return '∅';
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  const scalar = value as string | number | boolean | bigint;
  return String(scalar);
}
