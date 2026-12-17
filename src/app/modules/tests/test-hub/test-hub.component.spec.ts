import { HttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../../shared/services/auth.service';
import { TestService } from '../../../shared/services/test.service';
import { TestHubComponent } from './test-hub.component';

describe('TestHubComponent', () => {
  let fixture: ComponentFixture<TestHubComponent>;
  let component: TestHubComponent;
  let getMainsTests: jasmine.Spy;

  beforeEach(async () => {
    getMainsTests = jasmine.createSpy('getMainsTests').and.returnValue(of([]));
    await TestBed.configureTestingModule({
      imports: [TestHubComponent],
      providers: [
        { provide: AuthService, useValue: { currentUser: () => ({ type: 'pre' }) } },
        { provide: TestService, useValue: { getUpcomingTests: () => of([]), getMainsTests } },
        { provide: HttpClient, useValue: { get: () => of({ data: [] }) } },
        provideRouter([])
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(TestHubComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('does not render a submitted test card', () => {
    component.tests.set([
      {
        _id: 'submitted',
        title: 'Submitted test',
        description: '',
        startTime: '2026-11-20T00:00:00.000Z',
        duration: 30,
        questions: [],
        stage: 'pre',
        submitted: true
      },
      {
        _id: 'available',
        title: 'Available test',
        description: '',
        startTime: '2026-11-25T00:00:00.000Z',
        duration: 30,
        questions: [],
        stage: 'pre',
        submitted: false
      }
    ]);
    fixture.detectChanges();

    const cards: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('.test-card');
    expect(cards.length).toBe(1);
    expect(cards[0].textContent).toContain('Available test');
    expect(cards[0].textContent).not.toContain('Submitted test');
  });

  it('loads optional Mains tests in the Manage Tests hub', () => {
    (component as any).loadTests('mains');
    expect(getMainsTests).toHaveBeenCalledWith(undefined, true);
  });

  it('shows optional subject before other Mains subject metadata', () => {
    expect(component.testSubjectLabel({
      _id: 'optional-test',
      title: 'Optional test',
      description: '',
      startTime: new Date().toISOString(),
      duration: 180,
      questions: [],
      stage: 'mains',
      optionalSubject: 'History',
      subject: 'General Studies'
    })).toBe('History');
  });

  it('shows optional subject on Test Series cards', () => {
    expect(component.seriesSubjectLabel({
      _id: 'series-1',
      name: 'Geography Series',
      optionalSubject: 'Geography',
      subject: 'General Studies',
      startDate: new Date().toISOString(),
      endDate: new Date().toISOString(),
      testDates: [],
      stage: 'mains'
    })).toBe('Geography');
  });

  it('shows scheduled series dates before questions are added', () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    component.series.set([{
      _id: 'series-1',
      name: 'New Mains Series',
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      testDates: [{
        date: tomorrow.toISOString(),
        time: '09:00',
        duration: 120,
        exam: { _id: 'exam-1', questionUids: [] }
      }],
      stage: 'mains'
    }]);
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('.series-card') as HTMLElement;
    const schedule = card.querySelector('.series-schedule') as HTMLElement;
    expect(schedule).toBeTruthy();
    expect(card.textContent).toContain('New Mains Series');
    expect(schedule.textContent).toContain('Exam Start Time');
    expect(fixture.nativeElement.querySelector('.start-exam-action')).toBeNull();
  });

  it('opens the existing test-start flow for tests and test-series exams from the hub', () => {
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    const startTime = new Date(Date.now() - 60_000).toISOString();
    const endTime = new Date(Date.now() + 60_000).toISOString();

    component.startTest({
      _id: 'test-1',
      title: 'Practice test',
      description: '',
      startTime,
      endTime,
      duration: 30,
      questions: [],
      stage: 'pre',
      canTake: true
    });
    component.startSeriesTest({
      date: new Date().toISOString(),
      exam: { _id: 'series-exam-1', questionUids: ['question-1'] },
      window: { canTake: true }
    }, 'pre');

    expect(router.navigate).toHaveBeenCalledWith(['/prelims-tests'], {
      queryParams: { startTestId: 'test-1' }
    });
    expect(router.navigate).toHaveBeenCalledWith(['/prelims-tests'], {
      queryParams: { startTestId: 'series-exam-1', startFromSeries: 'true' }
    });
  });
});
