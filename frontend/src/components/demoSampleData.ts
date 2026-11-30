// Interprets the POST /demo/sample-data response without trusting its shape.
export type SampleOutcome = 'loaded' | 'already' | 'invalid';
export function sampleOutcome(data: unknown): SampleOutcome {
  if (!data || typeof data !== 'object') return 'invalid';
  const created = (data as { created?: unknown }).created;
  return created === true ? 'loaded' : created === false ? 'already' : 'invalid';
}
// The button is only offered in the public demo, for the administrator role.
export function canOfferSampleData(demo: boolean, role: string | undefined): boolean {
  return demo && role === 'admin';
}
