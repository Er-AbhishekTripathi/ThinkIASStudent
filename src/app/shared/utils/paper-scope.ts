export function isEssayPaper(test: { paper?: string; subject?: string }): boolean {
  const paper = (test.paper || '').trim().toLocaleLowerCase();
  const subject = (test.subject || '').trim().toLocaleLowerCase();
  return paper === 'essay' || subject === 'essay';
}

export function isQualifyingPaper(test: { paper?: string; subject?: string }): boolean {
  const text = `${test.paper || ''} ${test.subject || ''}`.toLocaleLowerCase();
  return /paper\s*a/.test(text) || /paper\s*b/.test(text) || /qualifying/.test(text) || /compulsory/.test(text);
}

export function isSpecialMainsPaper(test: { paper?: string; subject?: string }): boolean {
  return isEssayPaper(test) || isQualifyingPaper(test);
}

export function matchesPaperFilter(test: { paper?: string; subject?: string; optionalSubject?: string }, requestedPaper: string): boolean {
  const requested = requestedPaper.trim().toLocaleLowerCase();
  const hasOptional = !!(test.optionalSubject || '').trim();
  if (requested === 'optional') return hasOptional;
  if (requested === 'qualifying' || /paper\s*a|paper\s*b/.test(requested)) return isQualifyingPaper(test) && !hasOptional;
  if (requested === 'essay') return isEssayPaper(test) && !hasOptional;
  if (!requested || requested === 'mains') return !isSpecialMainsPaper(test) && !hasOptional;
  return (test.paper || '').trim().toLocaleLowerCase() === requested && !hasOptional;
}

export function matchesLiveTestScope(subject: string, paper: string, optionalSubject: string, plan = ''): boolean {
  const value = (subject || '').trim().toLocaleLowerCase();
  const requested = paper.trim().toLocaleLowerCase();
  if (optionalSubject.trim() || requested === 'optional') return value.includes('optional');
  if (requested === 'essay') return value.includes('essay');
  if (requested === 'qualifying' || /paper\s*a|paper\s*b/.test(requested)) {
    return value.includes('compulsory') || value.includes('qualifying');
  }
  if (requested === 'prelims' || plan === 'pre') return value.includes('prelims');
  if (requested === 'mains' || !requested) return value.startsWith('gs paper');
  return value.startsWith('gs paper');
}
