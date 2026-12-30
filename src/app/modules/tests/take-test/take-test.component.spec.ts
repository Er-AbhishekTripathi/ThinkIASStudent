import { TakeTestComponent } from './take-test.component';

describe('TakeTestComponent option text', () => {
  const component: Pick<TakeTestComponent, 'getOptionText' | 'getOptionFormula' | 'selectedLanguage'> =
    Object.create(TakeTestComponent.prototype);

  it('uses the Hindi value from a Question Bank option', () => {
    component.selectedLanguage = 'hindi';

    expect(component.getOptionText({
      english: '1 and 3 only',
      hindi: 'केवल 1 और 3'
    })).toBe('केवल 1 और 3');
  });

  it('prefers Hindi option text over a legacy optionText string', () => {
    component.selectedLanguage = 'hindi';

    expect(component.getOptionText({
      optionText: 'English option',
      english: 'English option',
      hindi: 'हिंदी विकल्प'
    })).toBe('हिंदी विकल्प');
  });

  it('returns a math option formula for MathLive rendering', () => {
    expect(component.getOptionFormula({ formulaLatex: 'x^2' })).toBe('x^2');
  });

  it('ignores options without a LaTeX formula', () => {
    expect(component.getOptionFormula({ english: 'plain text' })).toBe('');
  });

  it('hides the API fallback label when a formula-only option is used', () => {
    component.selectedLanguage = 'english';

    expect(component.getOptionText({
      english: 'Option 1',
      formulaLatex: 'x^2'
    })).toBe('');
  });
});
