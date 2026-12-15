import { describe, it, expect } from 'vitest';
import { askToLink, takeLinkAsked } from './linkIntent';

describe('linkIntent', () => {
  it('hands over the member asked for once, then nothing', () => {
    expect(takeLinkAsked()).toBe(null);
    askToLink('m2');
    expect(takeLinkAsked()).toBe('m2');
    expect(takeLinkAsked()).toBe(null);
  });
});
