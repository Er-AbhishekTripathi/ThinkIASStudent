import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { Test, TestService } from '../../../shared/services/test.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { LanguageService } from '../../../shared/i18n/language.service';
import { RichViewComponent } from '../../../rich-editor/rich-view.component';
import { AuthService } from '../../../shared/services/auth.service';
import { environment } from '../../../../environment/environment';

type ExamStage = 'pre' | 'mains';
type ScheduleStatus = 'upcoming' | 'available' | 'completed' | 'closed';

interface SeriesTestSlot {
  date: string;
  time?: string;
  duration?: number;
  exam?: {
    _id?: string;
    startTime?: string;
    endTime?: string;
    questionUids?: string[];
  };
  window?: {
    canTake?: boolean;
    waiting?: boolean;
    endTime?: string;
  };
  result?: {
    score: number;
    totalMarks: number;
    percentage: number;
    _id?: string;
  };
}

interface StudentTestSeries {
  _id: string;
  name: string;
  nameHi?: string;
  nameHindi?: string;
  intro?: string;
  introHi?: string;
  subject?: string;
  optionalSubject?: string;
  paper?: string;
  startDate: string;
  endDate: string;
  testDates: SeriesTestSlot[];
  stage: ExamStage;
}

interface TestHubTest extends Test {
  stage: ExamStage;
  titleHi?: string;
  descriptionHi?: string;
  questionUids?: string[];
  marksPerQuestion?: number;
  negativeMarks?: number;
  canTake?: boolean;
  reopened?: boolean;
}

@Component({
  selector: 'app-test-hub',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, MatIconModule, TranslatePipe, RichViewComponent],
  templateUrl: './test-hub.component.html',
  styleUrl: './test-hub.component.css'
})
export class TestHubComponent implements OnInit, OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly testService = inject(TestService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);
  readonly currentUser = this.authService.currentUser;

  readonly heroEyebrow = computed(() => {
    const type = this.currentUser()?.type;
    if (type === 'combo') return 'PRELIMS & MAINS PREPARATION';
    if (type === 'mains') return 'MAINS PREPARATION';
    return 'PRELIMS PREPARATION';
  });

  readonly series = signal<StudentTestSeries[]>([]);
  readonly tests = signal<TestHubTest[]>([]);
  readonly availableTests = computed(() => this.tests().filter(test => !test.submitted));
  readonly seriesSearch = signal('');
  readonly seriesFilter = signal<'all' | ScheduleStatus>('all');
  readonly seriesTab = signal<'mains' | 'history' | 'available'>('mains');
  readonly filteredSeries = computed(() => {
    const query = this.seriesSearch().trim().toLocaleLowerCase();
    const filter = this.seriesFilter();
    const tab = this.seriesTab();
    return this.series().filter(item => {
      const text = `${item.name} ${item.nameHi || ''} ${item.nameHindi || ''}`.toLocaleLowerCase();
      const tabMatches = tab === 'mains'
        ? item.stage === 'mains'
        : tab === 'history'
          ? this.seriesStatus(item) === 'completed'
          : item.stage === 'mains' && this.seriesStatus(item) !== 'completed';
      return tabMatches &&
        (!query || text.includes(query)) &&
        (filter === 'all' || this.seriesStatus(item) === filter);
    });
  });
  readonly loading = signal(true);
  readonly loadErrors = signal<string[]>([]);
  readonly now = signal(Date.now());
  private pendingRequests = 0;
  private clock: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.clock = setInterval(() => this.now.set(Date.now()), 1000);
    const userType = this.currentUser()?.type;
    const stages: ExamStage[] = userType === 'combo'
      ? ['pre', 'mains']
      : userType === 'pre' || userType === 'mains'
        ? [userType]
        : [];

    this.pendingRequests = stages.length * 2;
    if (!this.pendingRequests) {
      this.loading.set(false);
      return;
    }

    stages.forEach(stage => {
      this.loadTests(stage);
      this.loadTestSeries(stage);
    });
  }

  ngOnDestroy(): void {
    if (this.clock) clearInterval(this.clock);
  }

  testsFor(stage: ExamStage): TestHubTest[] {
    return this.availableTests()
      .filter(test => test.stage === stage)
      .sort((first, second) => new Date(first.startTime).getTime() - new Date(second.startTime).getTime());
  }

  seriesFor(stage: ExamStage): StudentTestSeries[] {
    return this.series()
      .filter(item => item.stage === stage)
      .sort((first, second) => new Date(first.startDate).getTime() - new Date(second.startDate).getTime());
  }

  seriesIntroduction(item: StudentTestSeries): string {
    const content = this.language.content(item.intro, item.introHi);
    const questionCount = item.testDates.find(slot => Array.isArray(slot.exam?.questionUids))
      ?.exam?.questionUids?.length ?? 0;
    return content.replace(/\{\{questionCount\}\}/g, String(questionCount));
  }

  testRoute(stage: ExamStage): string {
    return stage === 'pre' ? '/prelims-tests' : '/mains-mentorship';
  }

  seriesRoute(stage: ExamStage): string {
    return stage === 'pre' ? '/prelims-test-series' : '/mains-test-series';
  }

  testQuestionCount(test: TestHubTest): number {
    return test.questionUids?.length || test.totalQuestions || test.questions?.length || 0;
  }

  testTotalMarks(test: TestHubTest): number {
    return test.totalMarks || (test.marksPerQuestion || 0) * this.testQuestionCount(test);
  }

  testSubjectLabel(test: TestHubTest): string {
    return test.optionalSubject?.trim() || test.subject?.trim() || test.paper?.trim() || '';
  }

  seriesSubjectLabel(series: StudentTestSeries): string {
    return series.optionalSubject?.trim() || series.subject?.trim() || series.paper?.trim() || '';
  }

  testStatus(test: TestHubTest): ScheduleStatus {
    if (test.submitted) return 'completed';
    if (this.canStartTest(test)) return 'available';
    if (new Date(test.startTime).getTime() > this.now()) return 'upcoming';
    return 'closed';
  }

  canStartTest(test: TestHubTest): boolean {
    if (test.submitted || !test.startTime) return false;
    const now = this.now();
    const start = new Date(test.startTime).getTime();
    const end = new Date(test.reopenUntil || test.endTime || '').getTime();
    if (Number.isFinite(end) && now > end) return false;
    if (test.canTake) return true;
    if (!Number.isFinite(end)) return false;
    if (test.reopened || test.reopenUntil) return now <= end;
    return now >= start && now <= end;
  }

  seriesStatus(item: StudentTestSeries): ScheduleStatus {
    const now = new Date(this.now());
    const start = new Date(item.startDate);
    const end = new Date(item.endDate);
    const slotEndTimes = item.testDates.map(slot => {
      const examEnd = slot.exam?.endTime ? new Date(slot.exam.endTime).getTime() : NaN;
      return Number.isFinite(examEnd)
        ? examEnd
        : this.slotStart(slot) + Number(slot.duration || 120) * 60_000;
    }).filter(Number.isFinite);
    if (slotEndTimes.length && Math.max(...slotEndTimes) < this.now()) return 'completed';
    if (this.isBeforeToday(end, now)) return 'completed';
    if (this.isAfterToday(start, now)) return 'upcoming';
    return 'available';
  }

  slotStatus(slot: SeriesTestSlot): ScheduleStatus {
    if (slot.result) return 'completed';
    if (this.canStartSlot(slot)) return 'available';
    if (this.slotStart(slot) > this.now()) return 'upcoming';
    return 'closed';
  }

  canStartSlot(slot: SeriesTestSlot): boolean {
    const endTime = new Date(slot.window?.endTime || slot.exam?.endTime || '').getTime();
    return !slot.result &&
      !!slot.exam &&
      !!slot.exam._id &&
      !!slot.exam.questionUids?.length &&
      !!slot.window?.canTake &&
      (!Number.isFinite(endTime) || this.now() <= endTime);
  }

  startTest(test: TestHubTest): void {
    if (this.canStartTest(test)) {
      if (test.stage === 'mains') {
        this.router.navigate(['/mains-mentorship'], {
          queryParams: test.optionalSubject?.trim()
            ? { optionalSubject: test.optionalSubject.trim() }
            : undefined
        });
        return;
      }
      this.router.navigate([this.testRoute(test.stage)], {
        queryParams: { startTestId: test._id }
      });
    }
  }

  startSeriesTest(slot: SeriesTestSlot, stage: ExamStage): void {
    if (stage === 'mains') {
      this.router.navigate(['/mains-test-series']);
      return;
    }
    if (this.canStartSlot(slot) && slot.exam?._id) {
      this.router.navigate([this.testRoute(stage)], {
        queryParams: { startTestId: slot.exam._id, startFromSeries: 'true' }
      });
    }
  }

  slotStart(slot: SeriesTestSlot): number {
    if (slot.exam?.startTime) return new Date(slot.exam.startTime).getTime();
    const date = new Date(slot.date);
    const [hour, minute] = String(slot.time || '09:00').split(':').map(Number);
    date.setHours(hour || 0, minute || 0, 0, 0);
    return date.getTime();
  }

  waiting(slot: SeriesTestSlot): boolean {
    return !slot.result && (!!slot.window?.waiting || this.slotStart(slot) > this.now());
  }

  isToday(date: string): boolean {
    return new Date(date).toDateString() === new Date(this.now()).toDateString();
  }

  displayStartTime(value?: string): string {
    const time = value?.trim() || '09:00';
    const twelveHourTime = time.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
    if (twelveHourTime) {
      return `${String(Number(twelveHourTime[1]) % 12 || 12).padStart(2, '0')}:${twelveHourTime[2]} ${twelveHourTime[3].toUpperCase()}`;
    }

    const twentyFourHourTime = time.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!twentyFourHourTime) return time;
    const hour = Number(twentyFourHourTime[1]);
    const minute = Number(twentyFourHourTime[2]);
    if (hour > 23 || minute > 59) return time;
    return `${String(hour % 12 || 12).padStart(2, '0')}:${twentyFourHourTime[2]} ${hour >= 12 ? 'PM' : 'AM'}`;
  }

  countdown(startTime: string | Date | number): string {
    const start = new Date(startTime).getTime();
    if (!Number.isFinite(start)) return '';
    const seconds = Math.floor(Math.max(0, start - this.now()) / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    const time = [hours, minutes, remainingSeconds].map(value => String(value).padStart(2, '0')).join(':');
    return days ? `${days}d ${time}` : time;
  }

  slotCountdown(slot: SeriesTestSlot): string {
    return this.countdown(this.slotStart(slot));
  }

  private loadTests(stage: ExamStage): void {
    const tests$ = stage === 'pre'
      ? this.testService.getUpcomingTests()
      : this.testService.getMainsTests(undefined, true);

    tests$.subscribe({
      next: tests => {
        this.tests.update(current => [
          ...current,
          ...tests.map(test => ({ ...test, stage }))
        ]);
        this.finishRequest();
      },
      error: error => {
        console.error(`Unable to load ${stage} tests:`, error);
        this.loadErrors.update(errors => [...errors, `Unable to load ${stage === 'pre' ? 'Prelims' : 'Mains'} tests.`]);
        this.finishRequest();
      }
    });
  }

  private loadTestSeries(stage: ExamStage): void {
    const path = stage === 'pre' ? 'prelims-ts' : 'mains-ts';
    const url = stage === 'mains'
      ? `${environment.apiUrl}/${path}/student/all?includeOptionalSubjects=true`
      : `${environment.apiUrl}/${path}/student/all`;
    this.http.get<{ data: Omit<StudentTestSeries, 'stage'>[] }>(url).subscribe({
      next: response => {
        this.series.update(current => [
          ...current,
          ...response.data.map(item => ({ ...item, stage }))
        ]);
        this.finishRequest();
      },
      error: error => {
        console.error(`Unable to load ${stage} test series:`, error);
        this.loadErrors.update(errors => [...errors, `Unable to load ${stage === 'pre' ? 'Prelims' : 'Mains'} test series.`]);
        this.finishRequest();
      }
    });
  }

  private finishRequest(): void {
    this.pendingRequests -= 1;
    if (this.pendingRequests === 0) this.loading.set(false);
  }

  private isBeforeToday(date: Date, today: Date): boolean {
    return date.getFullYear() < today.getFullYear() ||
      (date.getFullYear() === today.getFullYear() && date.getMonth() < today.getMonth()) ||
      (date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() < today.getDate());
  }

  private isAfterToday(date: Date, today: Date): boolean {
    return date.getFullYear() > today.getFullYear() ||
      (date.getFullYear() === today.getFullYear() && date.getMonth() > today.getMonth()) ||
      (date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() > today.getDate());
  }
}
