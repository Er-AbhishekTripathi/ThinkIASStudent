import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { of } from 'rxjs';

import { DashboardComponent, filterUpcomingSeriesExams, filterUpcomingTests, formatExamCountdown, getSeriesExamStatus, isTestSeriesClosed } from './dashboard.component';
import { AuthService } from '../../shared/services/auth.service';
import { LiveTestService } from '../../shared/services/live-test.service';
import { PublicPlanService } from '../../shared/services/public-plan.service';
import { TestService } from '../../shared/services/test.service';
import { UserService } from '../../shared/services/user.service';
import { AutoSaveService } from '../../shared/services/auto-save.service';

describe('DashboardComponent', () => {
  let component: DashboardComponent;
  let fixture: ComponentFixture<DashboardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        { provide: AuthService, useValue: { currentUser: () => null } },
        { provide: TestService, useValue: {} },
        { provide: LiveTestService, useValue: {} },
        { provide: UserService, useValue: { getActivePlanIds: () => of({ planIds: [] }) } },
        { provide: PublicPlanService, useValue: { getPlans: () => of([]) } },
        { provide: HttpClient, useValue: {} },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(DashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('only enables starting a dashboard test during its active window', () => {
    const now = Date.now();
    const test = {
      _id: 'test',
      title: 'Test',
      description: '',
      startTime: new Date(now - 60_000).toISOString(),
      endTime: new Date(now + 60_000).toISOString(),
      duration: 30,
      questions: []
    };

    expect(component.canStartUpcomingTest(test)).toBeTrue();
    expect(component.canStartUpcomingTest({
      ...test,
      startTime: new Date(now + 60_000).toISOString()
    })).toBeFalse();
    expect(component.canStartUpcomingTest({
      ...test,
      endTime: new Date(now - 60_000).toISOString()
    })).toBeFalse();
  });

  it('shows an active test with saved, unsubmitted progress as a re-attempt', () => {
    const now = Date.now();
    component.upcomingTests.set([{
      _id: 'unfinished-test',
      title: 'Unfinished test',
      description: '',
      startTime: new Date(now - 60_000).toISOString(),
      endTime: new Date(now + 60_000).toISOString(),
      duration: 30,
      questions: [],
      stage: 'mains'
    }]);
    spyOn(TestBed.inject(AutoSaveService), 'loadProgress').and.returnValue({
      testId: 'unfinished-test',
      answers: [null],
      timestamp: now,
      timeLeft: 1200
    });

    component.refreshInterruptedTests();

    expect(component.interruptedTests().map(test => test.testId)).toEqual(['unfinished-test']);
  });
});

describe('filterUpcomingTests', () => {
  const now = new Date(2026, 9, 8, 12).getTime();

  it('keeps unsubmitted upcoming and currently active tests', () => {
    const tests = [
      { _id: 'future', title: 'Future', description: '', startTime: '2026-10-09T00:00:00', endTime: '2026-10-09T23:59:59', duration: 30, questions: [], submitted: false },
      { _id: 'today', title: 'Today', description: '', startTime: '2026-10-08T01:00:00', endTime: '2026-10-08T23:59:59', duration: 30, questions: [], submitted: false },
      { _id: 'yesterday', title: 'Yesterday', description: '', startTime: '2026-10-07T23:59:00', endTime: '2026-10-09T23:59:59', duration: 30, questions: [], submitted: false },
      { _id: 'submitted', title: 'Submitted', description: '', startTime: '2026-10-09T00:00:00', endTime: '2026-10-09T23:59:59', duration: 30, questions: [], submitted: true },
      { _id: 'expired', title: 'Expired', description: '', startTime: '2026-10-09T00:00:00', endTime: '2026-10-07T23:59:59', duration: 30, questions: [], submitted: false }
    ];

    expect(filterUpcomingTests(tests, now).map(test => test._id)).toEqual(['future', 'today', 'yesterday']);
  });

  it('uses an active reopen deadline instead of the original expiry', () => {
    const tests = [
      { _id: 'reopened', title: 'Reopened', description: '', startTime: '2026-10-08T01:00:00', endTime: '2026-10-07T23:00:00', reopenUntil: '2026-10-08T13:00:00', duration: 30, questions: [], submitted: false }
    ];

    expect(filterUpcomingTests(tests, now).map(test => test._id)).toEqual(['reopened']);
  });

  it('keeps already-started tests visible while their test window is still active', () => {
    const tests = [
      { _id: 'active', title: 'Active', description: '', startTime: '2026-10-07T10:00:00', endTime: '2026-10-09T10:00:00', duration: 30, questions: [], submitted: false }
    ];

    expect(filterUpcomingTests(tests, now).map(test => test._id)).toEqual(['active']);
  });
});

describe('Test Series status', () => {
  const today = new Date(2026, 9, 8, 12).getTime();

  it('closes the series only after its end date', () => {
    expect(isTestSeriesClosed(new Date(2026, 9, 7, 23, 59), today)).toBeTrue();
    expect(isTestSeriesClosed('2026-10-08', today)).toBeFalse();
    expect(isTestSeriesClosed(new Date(2026, 9, 9), today)).toBeFalse();
  });

  it('keeps a series open between tests while opening scheduled tests at their configured time', () => {
    const exam = { startTime: new Date(2026, 9, 7, 9), seriesEndDate: new Date(2026, 9, 10), window: { canTake: false } };
    expect(getSeriesExamStatus(exam, today)).toBe('Open');
    expect(getSeriesExamStatus({ ...exam, startTime: new Date(2026, 9, 8, 13) }, today)).toBe('Upcoming');
    expect(getSeriesExamStatus({ ...exam, window: { canTake: true } }, today)).toBe('Available');
  });

  it('does not mark a test available after the series end date', () => {
    expect(getSeriesExamStatus({
      startTime: new Date(2026, 9, 8, 9),
      seriesEndDate: new Date(2026, 9, 7),
      window: { canTake: true }
    }, today)).toBe('Closed');
  });
});

describe('filterUpcomingSeriesExams', () => {
  const now = new Date(2026, 9, 8, 12).getTime();

  it('keeps upcoming and available unsubmitted exams, excluding open and closed ones', () => {
    const exams = [
      { id: 'future', startTime: new Date(2026, 9, 8, 13) },
      { id: 'open', startTime: new Date(2026, 9, 8, 11) },
      { id: 'in-progress', startTime: new Date(2026, 9, 8, 11), endTime: new Date(2026, 9, 8, 13) },
      { id: 'available', startTime: new Date(2026, 9, 8, 11), window: { canTake: true } },
      { id: 'submitted', startTime: new Date(2026, 9, 8, 13), result: { score: 10 } },
      { id: 'closed', startTime: new Date(2026, 9, 8, 13), seriesEndDate: new Date(2026, 9, 7) }
    ];

    expect(filterUpcomingSeriesExams(exams, now).map(exam => exam.id)).toEqual(['future', 'in-progress', 'available']);
  });
});

describe('formatExamCountdown', () => {
  const now = new Date(2026, 9, 8, 12).getTime();

  it('formats the remaining time until the scheduled start', () => {
    expect(formatExamCountdown(new Date(2026, 9, 8, 13, 5, 9), now)).toBe('01:05:09');
    expect(formatExamCountdown(new Date(2026, 9, 10, 14), now)).toBe('2d 02:00:00');
  });

  it('does not show negative time after the start', () => {
    expect(formatExamCountdown(new Date(now - 1000), now)).toBe('00:00:00');
  });
});
