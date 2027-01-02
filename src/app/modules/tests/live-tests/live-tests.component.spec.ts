import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { AuthService } from '../../../shared/services/auth.service';
import { TestService } from '../../../shared/services/test.service';

import { isTestExpired, LiveTestsComponent } from './live-tests.component';

describe('LiveTestsComponent', () => {
  let component: LiveTestsComponent;
  let fixture: ComponentFixture<LiveTestsComponent>;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let routeData: Record<string, unknown>;
  let mainsSubjectsRequested: string[];
  let mainsPapersRequested: string[];

  beforeEach(async () => {
    queryParams = new BehaviorSubject(convertToParamMap({}));
    routeData = {};
    mainsSubjectsRequested = [];
    mainsPapersRequested = [];
    await TestBed.configureTestingModule({
      imports: [LiveTestsComponent],
      providers: [
        { provide: AuthService, useValue: { currentUser: () => ({ role: 'student' }) } },
        {
          provide: TestService,
          useValue: {
            getUpcomingTests: () => of([]),
            getMainsTests: (subject?: string, _includeOptionalSubjects?: boolean, paper?: string) => {
              mainsSubjectsRequested.push(subject || '');
              mainsPapersRequested.push(paper || '');
              return of([]);
            },
            getTestById: () => of({})
          }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { data: routeData, queryParamMap: convertToParamMap({}) },
            queryParamMap: queryParams
          }
        },
        { provide: MatDialog, useValue: {} },
        { provide: MatSnackBar, useValue: {} },
        { provide: Router, useValue: {} }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(LiveTestsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows the admin introduction and matching booklet instructions in both languages', () => {
    const test = {
      introPage: '<p>English introduction</p>',
      introPageHi: '<p>हिंदी परिचय</p>',
      questionPaperInstructions: {
        en: { heading: 'INSTRUCTIONS', items: [{ label: '1', text: 'English instruction' }] },
        hi: { heading: 'अनुदेश', items: [{ label: '1', text: 'हिंदी निर्देश' }] }
      }
    };

    component.rulesLanguage = 'english';
    expect(component.getIntroContent(test)).toBe(test.introPage);
    expect(component.getQuestionPaperInstructions(test)?.items[0].text).toBe('English instruction');

    component.rulesLanguage = 'hindi';
    expect(component.getIntroContent(test)).toBe(test.introPageHi);
    expect(component.getQuestionPaperInstructions(test)?.items[0].text).toBe('हिंदी निर्देश');
  });

  it('fills the question-count placeholder and avoids repeating copied instructions', () => {
    const test = {
      introPage: '<p>This booklet contains {{questionCount}} questions.</p>',
      questionUids: ['q1', 'q2', 'q3']
    };
    const instructions = {
      heading: 'INSTRUCTIONS',
      html: '<p>This booklet contains 3 questions.</p>',
      items: []
    };

    component.rulesLanguage = 'english';
    expect(component.getIntroContent(test)).toBe(instructions.html);
    expect(component.isQuestionPaperInstructionsAlreadyIncluded(test, instructions)).toBeTrue();
  });

  it('generates a Hindi paper from translated questions instead of opening the English PDF', () => {
    const previousLanguage = localStorage.getItem('preferredLanguage');
    localStorage.setItem('preferredLanguage', 'hi');
    const test = {
      _id: 'translated-test',
      canTake: true,
      endTime: new Date(Date.now() + 60_000).toISOString(),
      questionPaperPDF: 'https://example.com/english.pdf',
      questions: [{ questionTextHi: 'हिंदी प्रश्न' }]
    };
    const downloadPdf = spyOn(component, 'downloadPdf');
    const open = spyOn(window, 'open');

    try {
      component.downloadQuestionPaper(test);

      expect(downloadPdf).toHaveBeenCalledWith('translated-test', 'hi');
      expect(open).not.toHaveBeenCalled();
    } finally {
      if (previousLanguage === null) {
        localStorage.removeItem('preferredLanguage');
      } else {
        localStorage.setItem('preferredLanguage', previousLanguage);
      }
    }
  });

  it('uses the uploaded English PDF when Hindi questions are not available', () => {
    const previousLanguage = localStorage.getItem('preferredLanguage');
    localStorage.setItem('preferredLanguage', 'hi');
    const test = {
      _id: 'english-only-test',
      canTake: true,
      endTime: new Date(Date.now() + 60_000).toISOString(),
      questionPaperPDF: 'https://example.com/english.pdf',
      questions: [{ questionTextHi: '' }]
    };
    const downloadPdf = spyOn(component, 'downloadPdf');
    const open = spyOn(window, 'open');

    try {
      component.downloadQuestionPaper(test);

      expect(open).toHaveBeenCalledWith(test.questionPaperPDF, '_blank');
      expect(downloadPdf).not.toHaveBeenCalled();
    } finally {
      if (previousLanguage === null) {
        localStorage.removeItem('preferredLanguage');
      } else {
        localStorage.setItem('preferredLanguage', previousLanguage);
      }
    }
  });

  it('does not return expired exams from search results', () => {
    component.tests.set([
      { title: 'Closed test', description: '', endTime: new Date(Date.now() - 1000).toISOString() },
      { title: 'Open test', description: '', endTime: new Date(Date.now() + 60_000).toISOString() }
    ]);
    component.search = 'test';

    expect(component.filteredTests.map(test => test.title)).toEqual(['Open test']);
  });

  it('keeps expired exams in the unsearched list so their closed status can be shown', () => {
    const expiredTest = { title: 'Closed test', description: '', endTime: new Date(Date.now() - 1000).toISOString() };
    component.tests.set([expiredTest]);

    expect(component.filteredTests).toEqual([expiredTest]);
    expect(component.isTestExpired(expiredTest)).toBeTrue();
  });

  it('shows only Mains tests assigned to the selected optional mentorship subject', () => {
    component.tests.set([
      { title: 'History Main Test', optionalSubject: 'History' },
      { title: 'Geography Main Test', optionalSubject: 'Geography' },
      { title: 'General Mains Test' }
    ]);
    queryParams.next(convertToParamMap({ optionalSubject: 'History' }));

    expect(component.filteredTests.map(test => test.title)).toEqual(['History Main Test']);
  });

  it('keeps Essay tests out of Mentorship Mains Test when no paper filter is set', () => {
    component.testKind = 'mains';
    component.paperFilter = '';
    component.tests.set([
      { title: 'Essay Test', paper: 'Essay', startTime: new Date().toISOString() },
      { title: 'GS-I Test', paper: 'GS-I', startTime: new Date().toISOString() },
      { title: 'General Mains Test', startTime: new Date().toISOString() }
    ]);

    expect(component.filteredTests.map(test => test.title).sort()).toEqual(['GS-I Test', 'General Mains Test']);
  });

  it('keeps Qualifying papers out of Mentorship Mains Test when no paper filter is set', () => {
    component.testKind = 'mains';
    component.paperFilter = '';
    component.tests.set([
      { title: 'Paper A Language', paper: 'Paper A (Indian Language)', startTime: new Date().toISOString() },
      { title: 'Paper B English', paper: 'Paper B (English)', startTime: new Date().toISOString() },
      { title: 'GS-I Test', paper: 'GS-I', startTime: new Date().toISOString() }
    ]);

    expect(component.filteredTests.map(test => test.title)).toEqual(['GS-I Test']);
  });

  it('shows only Essay tests when the Essay paper filter is set', () => {
    component.testKind = 'mains';
    component.tests.set([
      { title: 'Essay Test', paper: 'Essay' },
      { title: 'GS-I Test', paper: 'GS-I' },
      { title: 'General Mains Test' }
    ]);
    component.paperFilter = 'Essay';

    expect(component.filteredTests.map(test => test.title)).toEqual(['Essay Test']);
  });

  it('uses the Essay route data as a fixed paper filter without a query parameter', () => {
    component.ngOnDestroy();
    routeData['testKind'] = 'mains';
    routeData['paper'] = 'Essay';
    component.testKind = 'mains';
    component.ngOnInit();

    expect(component.paperFilter).toBe('Essay');
    expect(mainsPapersRequested).toContain('Essay');
    component.ngOnDestroy();
  });

  it('does not list Daily Answer Writing in the Essay tests list', () => {
    component.testKind = 'mains';
    component.paperFilter = 'Essay';
    component.tests.set([
      { title: 'Mains Daily Answer Writing', isAnswerWriting: true, startTime: new Date().toISOString() },
      { title: 'Essay Test', paper: 'Essay', startTime: new Date().toISOString() }
    ]);

    expect(component.filteredTests.map(test => test.title)).toEqual(['Essay Test']);
  });

  it('treats Subject Essay tests as Essay section tests', () => {
    component.testKind = 'mains';
    component.paperFilter = 'Essay';
    component.tests.set([
      { title: 'Subject Essay Test', subject: 'Essay' },
      { title: 'GS-I Test', subject: 'Polity', paper: 'GS-I' }
    ]);

    expect(component.filteredTests.map(test => test.title)).toEqual(['Subject Essay Test']);
  });

  it('reloads Mains tests when the Essay paper filter changes', () => {
    component.testKind = 'mains';
    queryParams.next(convertToParamMap({ paper: 'Essay' }));
    queryParams.next(convertToParamMap({}));

    expect(mainsPapersRequested).toEqual(['Essay', '']);
  });

  it('reloads Mains tests when the Optional Mentorship subject changes', () => {
    component.testKind = 'mains';
    queryParams.next(convertToParamMap({ optionalSubject: 'History' }));
    queryParams.next(convertToParamMap({}));

    expect(mainsSubjectsRequested).toEqual(['History', '']);
  });

  it('does not treat a stale available status as startable after expiry', () => {
    const expiredTest = {
      title: 'Closed test',
      startTime: new Date(Date.now() - 60_000).toISOString(),
      endTime: new Date(Date.now() - 1000).toISOString(),
      canTake: true
    };

    expect(component.canStartTest(expiredTest)).toBeFalse();
  });

  it('opens the existing rules and introduction flow for a Test Center series launch', () => {
    const exam = {
      _id: 'series-exam',
      title: 'Series exam',
      startTime: new Date(Date.now() - 60_000).toISOString(),
      endTime: new Date(Date.now() - 30_000).toISOString()
    };
    spyOn(TestBed.inject(TestService), 'getTestById').and.returnValue(of(exam as any));
    const showRules = spyOn(component, 'showTestRules');
    component['requestedStartTestId'] = 'series-exam';
    component['requestedStartFromSeries'] = true;
    component['requestedStartHandled'] = false;

    component['tryAutoStartRequestedTest']([]);

    expect(showRules).toHaveBeenCalledWith(exam, true);
  });

  it('does not auto-open direct Mains tests in the exam room', () => {
    component.testKind = 'mains';
    component['requestedStartTestId'] = 'direct-mains-test';
    component['requestedStartFromSeries'] = false;
    component['requestedStartHandled'] = false;
    const showRules = spyOn(component, 'showTestRules');

    component['tryAutoStartRequestedTest']([]);

    expect(showRules).not.toHaveBeenCalled();
  });

  it('formats long test countdowns with days and a live time value', () => {
    const now = Date.parse('2026-12-02T05:30:00Z');
    component.now = now;
    const startTime = new Date(now + (((2 * 24 + 3) * 60 + 4) * 60 + 5) * 1000).toISOString();

    expect(component.countdown({ startTime })).toBe('2d 03:04:05');
  });
});

describe('isTestExpired', () => {
  const now = new Date('2026-10-08T00:00:00Z').getTime();

  it('detects an expired test', () => {
    expect(isTestExpired({ endTime: '2026-10-07T23:59:59Z' }, now)).toBeTrue();
  });

  it('honors an active reopen deadline', () => {
    expect(isTestExpired({
      endTime: '2026-10-07T23:59:59Z',
      reopenUntil: '2026-10-08T01:00:00Z'
    }, now)).toBeFalse();
  });
});
