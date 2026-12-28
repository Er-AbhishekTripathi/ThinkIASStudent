export function isEssayPaper(test: { paper?: string; subject?: string }): boolean {
  const paper = (test.paper || '').trim().toLocaleLowerCase();
  const subject = (test.subject || '').trim().toLocaleLowerCase();
  return paper === 'essay' || subject === 'essay';
}

export function isQualifyingPaper(test: { paper?: string; subject?: string }): boolean {
  const text = `${test.paper || ''} ${test.subject || ''}`.toLocaleLowerCase();
  return /paper\s*a/.test(text) || /paper\s*b/.test(text) || /qualifying/.test(text);
}

export function isSpecialMainsPaper(test: { paper?: string; subject?: string }): boolean {
  return isEssayPaper(test) || isQualifyingPaper(test);
}

export function matchesPaperFilter(test: { paper?: string; subject?: string }, requestedPaper: string): boolean {
  const requested = requestedPaper.trim().toLocaleLowerCase();
  if (!requested) return !isSpecialMainsPaper(test);
  if (requested === 'essay') return isEssayPaper(test);
  if (/paper\s*a/.test(requested)) return /paper\s*a/.test((test.paper || '').toLocaleLowerCase())
    || /paper\s*a/.test((test.subject || '').toLocaleLowerCase());
  if (/paper\s*b/.test(requested)) return /paper\s*b/.test((test.paper || '').toLocaleLowerCase())
    || /paper\s*b/.test((test.subject || '').toLocaleLowerCase());
  return (test.paper || '').trim().toLocaleLowerCase() === requested;
}

export function matchesLiveTestScope(subject: string, paper: string, optionalSubject: string, plan = ''): boolean {
  const value = (subject || '').trim().toLocaleLowerCase();
  const requested = paper.trim().toLocaleLowerCase();
  if (optionalSubject.trim()) return value.includes('optional');
  if (requested === 'essay') return value.includes('essay');
  if (requested === 'mains') return !value.includes('essay');
  if (/paper\s*a|paper\s*b|qualifying/.test(requested)) return value.includes('compulsory');
  if (plan === 'pre') return value.includes('prelims');
  return value.startsWith('gs paper');
}
