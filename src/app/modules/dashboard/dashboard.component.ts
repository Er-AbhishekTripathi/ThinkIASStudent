import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { AfterViewChecked, Component, computed, ElementRef, inject, signal, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environment/environment';
import { MatDialog } from '@angular/material/dialog';
import { AuthService } from '../../shared/services/auth.service';
import { Test, TestService } from '../../shared/services/test.service';
import { LiveTest, LiveTestService } from '../../shared/services/live-test.service';
import { PaymentDialogComponent } from './payment-dialog/payment-dialog.component';
import { UserService } from '../../shared/services/user.service';
import { AutoSaveService } from '../../shared/services/auto-save.service';

import { Plan, PublicPlanService } from '../../shared/services/public-plan.service';
import { Testimonial, TestimonialService } from '../../shared/services/testimonial.service';
import { ReviewSliderComponent } from '../homepage/review-slider/review-slider.component';
import { Chart, registerables } from 'chart.js';

Chart.register(...registerables);

interface DashboardSeriesExam {
  startTime: string | Date;
  examTitle?: string;
  seriesName?: string;
  optionalSubject?: string;
  duration?: number;
  seriesStartDate?: string | Date;
  seriesEndDate?: string | Date;
  endTime?: string | Date;
  window?: { canTake?: boolean };
  result?: unknown;
  exam?: { _id?: string; questionUids?: string[] };
}

interface DashboardTest extends Test {
  stage: 'pre' | 'mains';
}

interface DashboardRetryTest {
  testId: string;
  title: string;
  startTime: string | Date;
  duration?: number;
  stage: 'pre' | 'mains';
  isSeries: boolean;
  optionalSubject?: string;
}

export function filterUpcomingTests(tests: Test[], now = Date.now()): Test[] {
  return tests.filter(test => {
    const startTime = new Date(test.startTime).getTime();
    const expiryTime = new Date(test.reopenUntil || test.endTime || '').getTime();
    return !test.submitted &&
      Number.isFinite(startTime) &&
      Number.isFinite(expiryTime) &&
      expiryTime > now;
  });
}

export function isTestSeriesClosed(endDate: string | Date | null | undefined, now = Date.now()): boolean {
  if (!endDate) return false;

  const seriesEndDate = typeof endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(endDate)
    ? new Date(`${endDate}T00:00:00`)
    : new Date(endDate);
  const today = new Date(now);

  return Number.isFinite(seriesEndDate.getTime()) &&
    (seriesEndDate.getFullYear() < today.getFullYear() ||
      (seriesEndDate.getFullYear() === today.getFullYear() && seriesEndDate.getMonth() < today.getMonth()) ||
      (seriesEndDate.getFullYear() === today.getFullYear() && seriesEndDate.getMonth() === today.getMonth() &&
        seriesEndDate.getDate() < today.getDate()));
}

export function getSeriesExamStatus(exam: DashboardSeriesExam, now = Date.now()): 'Closed' | 'Available' | 'Upcoming' | 'Open' {
  if (isTestSeriesClosed(exam.seriesEndDate, now)) return 'Closed';
  if (exam.window?.canTake) return 'Available';
  if (exam.startTime && new Date(exam.startTime).getTime() > now) return 'Upcoming';
  return 'Open';
}

export function filterUpcomingSeriesExams<T extends {
  startTime: string | Date;
  endTime?: string | Date;
  seriesEndDate?: string | Date;
  window?: { canTake?: boolean };
  result?: unknown;
}>(exams: T[], now = Date.now()): T[] {
  return exams.filter(exam => {
    const status = getSeriesExamStatus(exam, now);
    const examEndTime = exam.endTime ? new Date(exam.endTime).getTime() : NaN;
    const inProgress = status === 'Open' && Number.isFinite(examEndTime) && examEndTime > now;
    return !exam.result && (status === 'Upcoming' || status === 'Available' || inProgress);
  });
}

export function formatExamCountdown(startTime: string | Date, now = Date.now()): string {
  const start = new Date(startTime).getTime();
  if (!Number.isFinite(start)) return '00:00:00';

  const totalSeconds = Math.ceil(Math.max(0, start - now) / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const time = [hours, minutes, seconds].map(value => String(value).padStart(2, '0')).join(':');

  return days ? `${days}d ${time}` : time;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [TranslatePipe, 
    CommonModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    RouterLink,
    ReviewSliderComponent
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent implements OnInit, OnDestroy, AfterViewChecked {
  private authService = inject(AuthService);
  private testService = inject(TestService);
  private liveTestService = inject(LiveTestService);
  private userService = inject(UserService);
  private planService = inject(PublicPlanService);
  private autoSaveService = inject(AutoSaveService);
  private http = inject(HttpClient);

  private router = inject(Router);
  private dialog = inject(MatDialog);

  currentUser = this.authService.currentUser;
  upcomingTests = signal<DashboardTest[]>([]);
  interruptedTests = signal<DashboardRetryTest[]>([]);
  prelimsExams = signal<DashboardSeriesExam[]>([]);
  mainsExams = signal<DashboardSeriesExam[]>([]);
  prelimsUpcomingExams = computed(() => {
    this.liveClock();
    return filterUpcomingSeriesExams(this.prelimsExams());
  });
  mainsUpcomingExams = computed(() => {
    this.liveClock();
    return filterUpcomingSeriesExams(this.mainsExams());
  });
  hasUpcomingSeriesExams = computed(() => {
    const type = this.currentUser()?.type;
    return ((type === 'pre' || type === 'combo') && this.prelimsUpcomingExams().length > 0) ||
      ((type === 'mains' || type === 'combo') && this.mainsUpcomingExams().length > 0);
  });
  prelimsCompletedCount = computed(() => this.prelimsExams().filter(exam => !!exam.result).length);
  mainsCompletedCount = computed(() => this.mainsExams().filter(exam => !!exam.result).length);
  liveTests = signal<LiveTest[]>([]);
  liveClock = signal(0);
  recentResults = signal<any[]>([]);
  activePlanIds = signal<string[]>([]);
  completedTestsCount = signal<number>(0);
  totalTestsCount = signal<number>(0);
  prelimsTestsCount = signal<number>(0);
  mainsTestsCount = signal<number>(0);
  prelimsTestSeriesCount = signal<number>(0);
  mainsTestSeriesCount = signal<number>(0);
  managedTestsCount = computed(() => {
    const type = this.currentUser()?.type;
    return (type === 'pre' || type === 'combo' ? this.prelimsTestsCount() : 0) +
      (type === 'mains' || type === 'combo' ? this.mainsTestsCount() : 0);
  });
  testSeriesCount = computed(() => {
    const type = this.currentUser()?.type;
    return (type === 'pre' || type === 'combo' ? this.prelimsTestSeriesCount() : 0) +
      (type === 'mains' || type === 'combo' ? this.mainsTestSeriesCount() : 0);
  });
  totalStudentsCount = signal<number>(0);
  totalResultsCount = signal<number>(0);
  
  loading = signal<boolean>(true);
  plans = signal<Plan[]>([]);
  @ViewChild('performanceChart') performanceChart?: ElementRef<HTMLCanvasElement>;
  private performanceChartInstance: Chart | null = null;
  private liveTimer: ReturnType<typeof setInterval> | null = null;

  examStatus(exam: DashboardSeriesExam): string {
    return getSeriesExamStatus(exam);
  }

  canStartSeriesExam(exam: DashboardSeriesExam): boolean {
    return !exam.result &&
      this.examStatus(exam) === 'Available' &&
      !!exam.exam?._id &&
      !!exam.exam.questionUids?.length &&
      !!exam.window?.canTake;
  }

  dashboardExamTitle(title?: string): string {
    let cleanTitle = (title || '').trim();
    if (!cleanTitle) return '';

    cleanTitle = cleanTitle
      .replace(/\s*(?:[-–—|,:]\s*)?\b\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{2,4}\b.*$/i, '')
      .replace(/\s*(?:[-–—|,:]\s*)?\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b.*$/i, '')
      .replace(/\s*(?:[-–—|,:]\s*)?test\s+series\s*$/i, '')
      .replace(/\s*(?:[-–—|,:]\s*)?test\s*$/i, '')
      .trim();

    return cleanTitle.replace(/\s*[-–—|,:]\s*$/, '').trim();
  }

  startSeriesExam(exam: DashboardSeriesExam): void {
    if (this.canStartSeriesExam(exam) && exam.exam?._id) {
      this.router.navigate(['/take-test', exam.exam._id]);
    }
  }

  examCountdown(exam: { startTime: string | Date }): string {
    this.liveClock();
    return formatExamCountdown(exam.startTime);
  }

  canStartUpcomingTest(test: Test): boolean {
    this.liveClock();
    const now = Date.now();
    const startTime = new Date(test.startTime).getTime();
    const endTime = new Date(test.reopenUntil || test.endTime || '').getTime();

    if (test.submitted || (Number.isFinite(endTime) && now >= endTime)) return false;
    if (test.canTake) return true;
    if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) return false;
    if (test.reopened || test.reopenUntil) return now < endTime;
    return now >= startTime && now < endTime;
  }

  private startLiveClock() {
    if (!this.liveTimer) {
      this.liveTimer = setInterval(() => this.liveClock.update(value => value + 1), 1000);
    }
  }

  ngOnInit() {
    this.planService.getPlans().subscribe({ next: plans => this.plans.set(plans), error: error => console.error('Error loading plans:', error) });
    this.userService.getActivePlanIds().subscribe({
      next: response => this.activePlanIds.set(response.planIds || []),
      error: error => console.error('Error loading active plans:', error)
    });
    const user = this.currentUser();
    
    if (user?.role === 'student') {
      if (user.type === 'fresh') {
        this.loadFreshStudentData();
      } else {
        if (user.type === 'pre' || user.type === 'combo') {
          this.loadPreStudentData();
        }
        if (user.type === 'mains' || user.type === 'combo') {
          this.loadLiveTests();
        }
        if (user.type === 'mains') {
          this.loading.set(false);
        }
      }
    } else if (user?.role === 'admin') {
      this.loadAdminData();
    }
  }

  ngOnDestroy() {
    this.performanceChartInstance?.destroy();
    if (this.liveTimer) {
      clearInterval(this.liveTimer);
      this.liveTimer = null;
    }
  }

  ngAfterViewChecked() {
    if (!this.performanceChartInstance && this.recentResults().length) {
      this.renderPerformanceChart();
    }
  }

  // Open payment dialog
  openPaymentDialog(plan: string) {
    const dialogRef = this.dialog.open(PaymentDialogComponent, {
      width: '600px',
      maxWidth: '95vw',
      data: { selectedPlan: plan },
      disableClose: true
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result) {
        this.ngOnInit();
        // Payment was successful, reload user data
        console.log('Payment completed successfully');
        // You can add logic here to refresh the user data if needed
      } else {
        console.log('Payment cancelled');
      }
    });
  }

  loadFreshStudentData() {
    this.loading.set(true);
    
    setTimeout(() => {
      this.loading.set(false);
    }, 1000);

    // this.testService.getUpcomingTests().subscribe({
    //   next: (tests) => {
    //     this.upcomingTests.set(tests.slice(0, 2));
    //   },
    //   error: (error) => {
    //     console.error('Error loading upcoming tests:', error);
    //   }
    // });
  }

  loadPreStudentData() {
    this.loading.set(true);
    this.loadSeriesExams('pre');
    
    this.testService.getUpcomingTests().subscribe({
      next: (tests) => {
        this.prelimsTestsCount.set(filterUpcomingTests(tests).length);
        this.addUpcomingTests(tests, 'pre');
      },
      error: (error) => {
        console.error('Error loading upcoming tests:', error);
      }
    });

    this.testService.getStudentResults().subscribe({
      next: (results) => {
        const attemptedResults = results.filter(result =>
          !!result?._id && !!result.test?._id
        );
        this.recentResults.set(attemptedResults.slice(0, 5));
        this.completedTestsCount.set(attemptedResults.length);
        this.loading.set(false);
        setTimeout(() => this.renderPerformanceChart());
      },
      error: (error) => {
        console.error('Error loading student results:', error);
        this.loading.set(false);
      }
    });
  }

  loadLiveTests() {
    this.loadSeriesExams('mains');
    this.testService.getMainsTests(undefined, true).subscribe({
      next: tests => {
        this.mainsTestsCount.set(filterUpcomingTests(tests).length);
        this.addUpcomingTests(tests, 'mains');
      },
      error: error => console.error('Error loading mains test count:', error)
    });
    this.liveTestService.getAllStudentTests().subscribe({
      next: (response) => {
        const tests = (response.data || []).filter((test) => test.status !== 'expired').slice(0, 3);
        this.liveTests.set(tests);
        this.startLiveClock();
      },
      error: (error) => console.error('Error loading live tests:', error)
    });
  }

  private loadSeriesExams(kind: 'pre' | 'mains') {
    const path = kind === 'pre' ? 'prelims-ts' : 'mains-ts';
    const params: Record<string, string> = {};
    if (kind === 'mains') params['includeOptionalSubjects'] = 'true';
    this.http.get<{ data: any[] }>(`${environment.apiUrl}/${path}/student/all`, { params }).subscribe({
      next: response => {
        const series = response.data || [];
        (kind === 'pre' ? this.prelimsTestSeriesCount : this.mainsTestSeriesCount).set(series.length);
        const exams = series.flatMap((series: any) =>
          (series.testDates || [])
            .filter((slot: any) => !!slot.exam)
            .map((slot: any) => ({
              ...slot,
              seriesName: series.name,
              optionalSubject: series.optionalSubject,
              seriesStartDate: series.startDate,
              seriesEndDate: series.endDate,
              endTime: slot.exam.endTime,
              examTitle: slot.exam.title || series.name,
              startTime: slot.exam.startTime || slot.date,
              duration: slot.exam.duration || slot.duration
            }))
        ).sort((first: any, second: any) => {
          const firstTime = new Date(first.startTime).getTime();
          const secondTime = new Date(second.startTime).getTime();
          const now = Date.now();
          const firstUpcoming = firstTime >= now;
          const secondUpcoming = secondTime >= now;
          if (firstUpcoming !== secondUpcoming) return firstUpcoming ? -1 : 1;
          return firstUpcoming ? firstTime - secondTime : secondTime - firstTime;
        });
        (kind === 'pre' ? this.prelimsExams : this.mainsExams).set(exams);
        this.refreshInterruptedTests();
        if (exams.some((exam: any) => this.examStatus(exam) === 'Upcoming')) {
          this.startLiveClock();
        }
      },
      error: error => console.error(`Error loading ${kind} series exams:`, error)
    });
  }

  private addUpcomingTests(tests: Test[], stage: 'pre' | 'mains'): void {
    const visibleTests = filterUpcomingTests(tests).map(test => ({ ...test, stage }));
    this.upcomingTests.update(current => {
      const byId = new Map(current.map(test => [test._id, test]));
      visibleTests.forEach(test => byId.set(test._id, test));
      return [...byId.values()].sort((first, second) =>
        new Date(first.startTime).getTime() - new Date(second.startTime).getTime()
      );
    });
    this.refreshInterruptedTests();
    if (visibleTests.length) this.startLiveClock();
  }

  refreshInterruptedTests(): void {
    const retryTests = new Map<string, DashboardRetryTest>();

    this.upcomingTests().forEach(test => {
      if (this.canStartUpcomingTest(test) && this.hasSavedProgress(test._id)) {
        retryTests.set(test._id, {
          testId: test._id,
          title: test.title,
          startTime: test.startTime,
          duration: test.duration,
          stage: test.stage,
          isSeries: false,
          optionalSubject: test.optionalSubject
        });
      }
    });

    const seriesExams = [
      ...this.prelimsUpcomingExams().map(exam => ({ exam, stage: 'pre' as const })),
      ...this.mainsUpcomingExams().map(exam => ({ exam, stage: 'mains' as const }))
    ];
    seriesExams.forEach(({ exam, stage }) => {
      const testId = exam.exam?._id;
      if (testId && this.canStartSeriesExam(exam) && this.hasSavedProgress(testId)) {
        retryTests.set(testId, {
          testId,
          title: exam.examTitle || exam.seriesName || 'Test',
          startTime: exam.startTime,
          duration: exam.duration,
          stage,
          isSeries: true,
          optionalSubject: exam.optionalSubject
        });
      }
    });

    this.interruptedTests.set([...retryTests.values()].sort((first, second) =>
      new Date(first.startTime).getTime() - new Date(second.startTime).getTime()
    ));
  }

  resumeInterruptedTest(test: DashboardRetryTest): void {
    if (!this.hasSavedProgress(test.testId)) return;
    const isAvailable = test.isSeries
      ? [...this.prelimsExams(), ...this.mainsExams()].some(exam =>
          exam.exam?._id === test.testId && this.canStartSeriesExam(exam)
        )
      : this.upcomingTests().some(item =>
          item._id === test.testId && this.canStartUpcomingTest(item)
        );

    if (isAvailable) this.router.navigate(['/take-test', test.testId]);
  }

  private hasSavedProgress(testId: string): boolean {
    const progress = this.autoSaveService.loadProgress(testId);
    return progress?.testId === testId &&
      Array.isArray(progress.answers) &&
      Number.isFinite(progress.timestamp) &&
      Number.isFinite(progress.timeLeft) &&
      progress.timeLeft > 0;
  }

  isLiveTestActive(test: LiveTest): boolean {
    this.liveClock();
    const now = Date.now();
    const start = new Date(test.startDateTime).getTime();
    const end = new Date(test.endDateTime).getTime();
    return now >= start && now <= end && test.status !== 'submitted';
  }

  liveTestCountdown(test: LiveTest): string {
    this.liveClock();
    const now = Date.now();
    const start = new Date(test.startDateTime).getTime();
    const end = new Date(test.endDateTime).getTime();
    const remaining = Math.max(0, (now < start ? start : end) - now) / 1000;
    const hours = Math.floor(remaining / 3600);
    const minutes = Math.floor((remaining % 3600) / 60);
    const secs = Math.floor(remaining % 60);
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  private renderPerformanceChart() {
    const canvas = this.performanceChart?.nativeElement;
    const results = [...this.recentResults()].reverse();
    if (!canvas || results.length === 0) return;

    this.performanceChartInstance?.destroy();
    this.performanceChartInstance = new Chart(canvas, {
      type: 'line',
      data: {
        labels: results.map(result => result.test?.title || 'Test'),
        datasets: [{
          data: results.map(result => this.getResultPercentage(result)),
          borderColor: '#198754',
          backgroundColor: 'rgba(25, 135, 84, .12)',
          pointBackgroundColor: '#ffffff',
          pointBorderColor: '#198754',
          pointBorderWidth: 3,
          pointRadius: 5,
          pointHoverRadius: 7,
          borderWidth: 3,
          fill: true,
          tension: .35
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: context => `${Number(context.parsed.y ?? 0).toFixed(1)}% of total marks` } }
        },
        scales: {
          y: { min: 0, max: 100, ticks: { callback: value => `${value}%` }, grid: { color: '#e7eef2' } },
          x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 5 } }
        }
      }
    });
  }

  private getResultPercentage(result: any): number {
    const percentage = Number(result.percentage);
    if (Number.isFinite(percentage)) return Math.max(0, Math.min(100, percentage));

    const score = Number(result.score);
    const totalMarks = Number(result.totalMarks);
    return totalMarks > 0 ? Math.max(0, Math.min(100, (score / totalMarks) * 100)) : 0;
  }

  loadAdminData() {
    this.loading.set(true);
    
    this.testService.getPlatformStatistics().subscribe({
      next: (stats) => {
        this.totalStudentsCount.set(stats.totalStudents);
        this.totalResultsCount.set(stats.totalResults);
        this.totalTestsCount.set(stats.totalTests);
        this.loading.set(false);
      },
      error: (error) => {
        console.error('Error loading platform statistics:', error);
        this.loadFallbackAdminData();
      }
    });
  }

  loadFallbackAdminData() {
    this.testService.getAllResults().subscribe({
      next: (results) => {
        this.totalResultsCount.set(results.length);
        this.loading.set(false);
      },
      error: (error) => {
        console.error('Error loading results:', error);
        this.loading.set(false);
      }
    });
  }

  getRecentPerformance(): string {
    const results = this.recentResults();
    if (results.length === 0) return 'No tests taken yet';
    
    const avgPercentage = results.reduce((sum, result) => sum + parseFloat(result.percentage), 0) / results.length;
    return `Average: ${avgPercentage.toFixed(1)}%`;
  }

  getUserTypeLabel(): string {
    const type = this.currentUser()?.type;
    return type === 'pre' ? 'Prelims' : type === 'mains' ? 'Mains' : type === 'combo' ? 'Prelims + Mains' : 'Fresh Student';
  }

  getPurchasedPlanNames(): string[] {
    const activeIds = this.activePlanIds();
    return this.plans()
      .filter(plan => activeIds.includes(plan.id))
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))
      .map(plan => plan.name);
  }

  navigateToStudentsList() {
    this.router.navigate(['/students-list']);
  }
  // getMe(){
  //   this.userService.getMe().subscribe({
  //     next: (results:any) => {
  //       console.log(results)
  //     },
  //     error: (error:any) => {
  //       // console.error('Error loading results:', error);
  //       // this.loading.set(false);
  //     }
  //   });
  // }
}
