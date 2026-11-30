import { describe, expect, it } from 'vitest';
import { canOfferSampleData, sampleOutcome } from './demoSampleData';
describe('demo sample data helpers', () => {
  it('maps responses', () => {
    expect(sampleOutcome({ created: true, counts: {} })).toBe('loaded');
    expect(sampleOutcome({ created: false })).toBe('already');
    for (const bad of [undefined, null, 'x', 1, {}, { created: 'yes' }]) expect(sampleOutcome(bad)).toBe('invalid');
  });
  it('offers the button only to the demo administrator', () => {
    expect(canOfferSampleData(true, 'admin')).toBe(true);
    expect(canOfferSampleData(true, 'doctor')).toBe(false);
    expect(canOfferSampleData(false, 'admin')).toBe(false);
    expect(canOfferSampleData(true, undefined)).toBe(false);
  });
});
