import { matchesLiveTestScope } from './paper-scope';

describe('matchesLiveTestScope', () => {
  it('keeps Essay live tests out of the Mains section', () => {
    expect(matchesLiveTestScope('Essay Paper', 'Mains', '')).toBeFalse();
    expect(matchesLiveTestScope('GS Paper I', 'Mains', '')).toBeTrue();
  });

  it('keeps Essay live tests in the Essay section only', () => {
    expect(matchesLiveTestScope('Essay Paper', 'Essay', '')).toBeTrue();
    expect(matchesLiveTestScope('GS Paper I', 'Essay', '')).toBeFalse();
  });
});
