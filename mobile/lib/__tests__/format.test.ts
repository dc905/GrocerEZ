/// <reference types="jest" />
import { money, normalizeText, quantity, tagLabel, timeAgo, unitPrice, weekday } from '../format';
import { translate } from '../i18n';
import { parsePrice } from '../price-input';

describe('money', () => {
  it('writes Quebec French and English formats', () => {
    expect(money(499, 'fr')).toBe('4,99 $');
    expect(money(499, 'en')).toBe('$4.99');
    expect(money(5, 'en')).toBe('$0.05');
    expect(money(-150, 'fr')).toBe('-1,50 $');
  });
});

describe('unitPrice', () => {
  it('labels per 100 g / ml and per unit', () => {
    expect(unitPrice(27.5, '100ml', 'en')).toBe('$0.28/100 ml');
    expect(unitPrice(41.6, 'unit', 'fr')).toBe('0,42 $/unité');
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-11-24T12:00:00Z');
  it('rounds to minutes, hours and days', () => {
    expect(timeAgo('2026-11-24T11:50:00Z', 'en', now)).toBe('10 min ago');
    expect(timeAgo('2026-11-24T11:59:50Z', 'fr', now)).toBe('à l’instant');
    expect(timeAgo('2026-11-24T09:00:00Z', 'fr', now)).toBe('il y a 3 h');
    expect(timeAgo('2026-11-23T12:00:00Z', 'en', now)).toBe('yesterday');
    expect(timeAgo('2026-11-20T12:00:00Z', 'fr', now)).toBe('il y a 4 j');
  });
});

describe('weekday', () => {
  it('names the day a sale ends', () => {
    expect(weekday('2026-11-25', 'en')).toBe('Wed');
    expect(weekday('2026-11-25', 'fr')).toBe('mer.');
  });
});

describe('quantity', () => {
  it('uses kg / L above 1000', () => {
    expect(quantity(300, 'g')).toBe('300 g');
    expect(quantity(1080, 'ml')).toBe('1.1 L');
    expect(quantity(0.5, 'unit')).toBe('× 0.5');
  });
});

describe('parsePrice', () => {
  it.each([
    ['4,99', 499],
    ['4.99', 499],
    ['$4.99', 499],
    ['4,99 $', 499],
    ['12', 1200],
    ['0.5', 50],
  ])('parses %s', (input, cents) => expect(parsePrice(input)).toBe(cents));

  it.each(['', 'abc', '4.999', '0', '-2', '99999'])('rejects %s', (input) => expect(parsePrice(input)).toBeNull());
});

describe('i18n', () => {
  it('fills variables in both languages', () => {
    expect(translate('fr', 'reports', { n: 12 })).toBe('12 signalements');
    expect(translate('en', 'reports', { n: 12 })).toBe('12 reports');
  });
  it('labels taste tags', () => {
    expect(tagLabel('cuisine:lebanese', 'fr')).toBe('Libanais');
    expect(tagLabel('cuisine:unknown', 'en')).toBe('unknown');
  });
});

describe('allergen and diet labels', () => {
  it('translates backend keys', () => {
    const { allergenLabel, dietLabel } = jest.requireActual('../i18n');
    expect(allergenLabel('tree-nuts', 'fr')).toBe('Noix');
    expect(allergenLabel('wheat', 'en')).toBe('Wheat / gluten');
    expect(dietLabel('low-carb', 'fr')).toBe('Moins de glucides');
    expect(dietLabel('unknown', 'en')).toBe('unknown');
  });
});

describe('normalizeText', () => {
  it('ignores case and accents so French and English searches match', () => {
    expect(normalizeText('Œufs Brûlés')).toBe('oeufs brules');
    expect(normalizeText('CRÈME')).toBe('creme');
  });
});

describe('new strings', () => {
  it('fills variables in both languages', () => {
    expect(translate('fr', 'reasonOnSale', { item: 'Poulet', store: 'Super C' })).toBe(
      'Poulet en spécial chez Super C',
    );
    expect(translate('en', 'weekProgress', { planned: 2, target: 5 })).toBe('2 / 5 dinners this week');
    expect(translate('fr', 'cookingFor', { n: 3 })).toBe('Recettes pour 3 portion(s)');
  });
});
