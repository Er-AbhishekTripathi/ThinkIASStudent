import { HttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../../shared/services/auth.service';
import { TestService } from '../../../shared/services/test.service';
import { TestHubComponent } from './test-hub.component';

describe('TestHubComponent', () => {
  let fixture: ComponentFixture<TestHubComponent>;
  let component: TestHubComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHubComponent],
      providers: [
        { provide: AuthService, useValue: { currentUser: () => ({ type: 'pre' }) } },
        { provide: TestService, useValue: { getUpcomingTests: () => of([]), getMainsTests: () => of([]) } },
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
});
