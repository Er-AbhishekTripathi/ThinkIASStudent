import { matchesLiveTestScope } from './paper-scope';

describe('matchesLiveTestScope', () => {
  it('keeps Essay live tests out of the Mains section', () => {
    expect(matchesLiveTestScope('Essay Paper', 'Mains', '')).toBeFalse();
    expect(matchesLiveTestScope('GS Paper I', 'Mains', '')).toBeTrue();
    expect(matchesLiveTestScope('Optional', 'Mains', '')).toBeFalse();
    expect(matchesLiveTestScope('Compulsory English', 'Mains', '')).toBeFalse();
  });

  it('keeps Optional and Qualifying live tests on their own pages', () => {
    expect(matchesLiveTestScope('Optional', 'Optional', '')).toBeTrue();
    expect(matchesLiveTestScope('GS Paper I', 'Optional', '')).toBeFalse();
    expect(matchesLiveTestScope('Compulsory English', 'Qualifying', '')).toBeTrue();
    expect(matchesLiveTestScope('GS Paper I', 'Qualifying', '')).toBeFalse();
  });

  it('keeps Essay live tests in the Essay section only', () => {
    expect(matchesLiveTestScope('Essay Paper', 'Essay', '')).toBeTrue();
    expect(matchesLiveTestScope('GS Paper I', 'Essay', '')).toBeFalse();
  });
});
