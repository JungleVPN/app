import { describe, expect, it } from 'vitest';
import { isPayFirst, parsePayFirstPercent } from '../index';

describe('isPayFirst', () => {
  it('puts nobody in the pay-first group at 0%', () => {
    expect(isPayFirst(777_000, 0)).toBe(false);
  });

  it('leaves out a user whose last two digits equal the percent', () => {
    expect(isPayFirst(123_425, 25)).toBe(false);
  });

  it('includes a user whose last two digits are one below the percent', () => {
    expect(isPayFirst(123_424, 25)).toBe(true);
  });

  it('leaves out a user whose last two digits are above the percent', () => {
    expect(isPayFirst(123_490, 25)).toBe(false);
  });

  it('puts everyone in the pay-first group at 100%', () => {
    expect(isPayFirst(123_499, 100)).toBe(true);
  });

  it('decides by the last two digits only, not the whole id', () => {
    expect(isPayFirst(1_000_010, 50)).toBe(true);
  });
});

describe('parsePayFirstPercent', () => {
  it.each([
    ['0', 0],
    ['1', 1],
    ['25', 25],
    ['100', 100],
    [' 30 ', 30],
  ])('reads %j as %d', (value, expected) => {
    expect(parsePayFirstPercent(value)).toBe(expected);
  });

  it.each([
    ['unset', undefined],
    ['null', null],
    ['empty', ''],
    ['blank', '  '],
    ['non-numeric', 'half'],
    ['partly numeric', '25%'],
    ['fractional', '12.5'],
    ['negative', '-5'],
    ['above 100', '101'],
  ])('treats a %s value as 0', (_label, value) => {
    expect(parsePayFirstPercent(value)).toBe(0);
  });
});
