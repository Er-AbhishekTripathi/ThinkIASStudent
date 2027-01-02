
import { ChangeDetectorRef, Component, inject, signal, OnInit, OnDestroy, TemplateRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatMenuModule } from '@angular/material/menu';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';

import { AuthService } from '../../../shared/services/auth.service';
import { TestService } from '../../../shared/services/test.service';
import { RichViewComponent } from '../../../rich-editor/rich-view.component';
import { CreateTestDialogComponent } from '../create-test-dialog/create-test-dialog.component';
import { matchesPaperFilter } from '../../../shared/utils/paper-scope';

export function isTestExpired(test: any, now = Date.now()): boolean {
  const expiry = new Date(test?.reopenUntil || test?.endTime || '').getTime();
  return Number.isFinite(expiry) && expiry <= now;
}

type QuestionPaperInstructions = {
  heading: string;
  html?: string;
  items: Array<{ label: string; text: string }>;
  note?: string;
};

@Component({
  selector: 'app-live-tests',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatTableModule,
    MatIconModule,
    MatDialogModule,
    MatSnackBarModule,
    MatProgressSpinnerModule,
    MatMenuModule,
    MatCheckboxModule,
    RichViewComponent
  ],
  templateUrl: './live-tests.component.html',
  styleUrl: './live-tests.component.css'
})
export class LiveTestsComponent implements OnInit, OnDestroy {
  private authService = inject(AuthService);
  private testService = inject(TestService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private changeDetector = inject(ChangeDetectorRef);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private rulesDialogRef?: MatDialogRef<unknown>;
  private introductionDialogRef?: MatDialogRef<unknown>;
  private autoStartTestSubscription?: Subscription;
  private requestedStartTestId = '';
  private requestedStartFromSeries = false;
  private requestedStartHandled = false;

  @ViewChild('rulesDialog') rulesDialog!: TemplateRef<unknown>;
  @ViewChild('introductionDialog') introductionDialog!: TemplateRef<unknown>;
  @ViewChild('essayQuestionsDialog') essayQuestionsDialog!: TemplateRef<unknown>;
  @ViewChild('essaySubmissionDialog') essaySubmissionDialog!: TemplateRef<unknown>;

  tests = signal<any[]>([]);
  now = Date.now();
  private clock: ReturnType<typeof setInterval> | null = null;
  private queryParamsSubscription?: Subscription;
  optionalSubjectFilter = '';
  paperFilter = '';
  search = '';
  statusFilter = 'all';
  dateFrom = '';
  dateTo = '';
  sortOrder = 'newest';

  get filteredTests() {
    const query = this.search.trim().toLowerCase();

    return this.tests()
      .filter((test) => {
        const text = [test.title, test.description, test.titleHi, test.descriptionHi].join(' ').toLowerCase();
        const matchesOptionalSubject = !this.optionalSubjectFilter ||
          test.optionalSubject?.trim().toLocaleLowerCase() === this.optionalSubjectFilter.toLocaleLowerCase();
        const matchesPaper = this.testKind !== 'mains' ? true : matchesPaperFilter(test, this.paperFilter);
        const matchesSearch = !query || (!isTestExpired(test, this.now) && text.includes(query));
        const matchesStatus = this.matchesStatusFilter(test);
        const matchesFrom = !this.dateFrom || new Date(test.startTime).getTime() >= new Date(`${this.dateFrom}T00:00:00`).getTime();
        const matchesTo = !this.dateTo || new Date(test.startTime).getTime() <= new Date(`${this.dateTo}T23:59:59`).getTime();

        return matchesOptionalSubject && matchesPaper && matchesSearch && matchesStatus && matchesFrom && matchesTo;
      })
      .sort((a, b) => {
        const startA = new Date(a.startTime).getTime();
        const startB = new Date(b.startTime).getTime();
        return (this.sortOrder === 'newest' ? startB - startA : startA - startB);
      });
  }

  get completedTestsCount(){return this.tests().filter(test => test.submitted).length;}
  loading = signal(false);
  pdfDownloading = signal<string | null>(null);
  isAdmin = this.authService.currentUser()?.role === 'admin';
  testKind = this.route.snapshot.data['testKind'] === 'mains' ? 'mains' : 'pre';

  // Rules modal state
  showRulesModal = false;
  showIntroPage = false; // New flag to toggle between rules and intro page
  rulesLanguage: 'english' | 'hindi' = 'english';
  agreeToRules = false;
  agreeToIntro = false; // New flag for intro page agreement
  selectedTest: any = null;
  private selectedTestAvailabilityConfirmed = false;
  showIntroductionModal = false;
  introductionTest: any = null;
  essayDialogTest: any = null;
  essayQuestions: Array<{ questionText?: string; questionTextHi?: string }> = [];
  essaySelectedFile: File | null = null;
  essaySelectedLanguage = '';
  private essayDialogRef?: MatDialogRef<unknown>;

  ngOnInit() {
    this.optionalSubjectFilter = this.route.snapshot.queryParamMap.get('optionalSubject')?.trim() || '';
    this.paperFilter = this.route.snapshot.queryParamMap.get('paper')?.trim() ||
      this.route.snapshot.data['paper']?.trim() || '';
    this.requestedStartTestId = this.route.snapshot.queryParamMap.get('startTestId') || '';
    this.requestedStartFromSeries = this.route.snapshot.queryParamMap.get('startFromSeries') === 'true';
    this.queryParamsSubscription = this.route.queryParamMap.subscribe((params) => {
      const optionalSubject = params.get('optionalSubject')?.trim() || '';
      const paper = params.get('paper')?.trim() || this.route.snapshot.data['paper']?.trim() || '';
      if (optionalSubject === this.optionalSubjectFilter && paper === this.paperFilter) return;
      this.optionalSubjectFilter = optionalSubject;
      this.paperFilter = paper;
      if (this.testKind === 'mains') this.loadTests();
    });
    this.loadTests();
    this.clock = setInterval(() => this.now = Date.now(), 1000);
  }

  clearFilters() {
    this.search = '';
    this.statusFilter = 'all';
    this.dateFrom = '';
    this.dateTo = '';
    this.sortOrder = 'newest';
  }

  matchesStatusFilter(test: any): boolean {
    const now = Date.now();
    const start = new Date(test.startTime).getTime();
    const end = new Date(test.endTime).getTime();

    switch (this.statusFilter) {
      case 'active':
        return now >= start && now <= end;
      case 'upcoming':
        return now < start;
      case 'closed':
        return now > end;
      case 'submitted':
        return !!test.submitted;
      case 'not-started':
        return !test.submitted;
      default:
        return true;
    }
  }

  ngOnDestroy() {
    if (this.clock) clearInterval(this.clock);
    this.queryParamsSubscription?.unsubscribe();
    this.autoStartTestSubscription?.unsubscribe();
    this.rulesDialogRef?.close();
    this.introductionDialogRef?.close();
    this.essayDialogRef?.close();
  }
  countdown(test: any): string {
    if (!test?.startTime) return '';
    const ms = +new Date(test.startTime) - this.now;
    if (ms <= 0) return '';
    const seconds = Math.floor(ms / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    const time = [hours, minutes, remainingSeconds].map(value => String(value).padStart(2, '0')).join(':');
    return days ? `${days}d ${time}` : time;
  }

  loadTests() {
    this.loading.set(true);
    if (this.isAdmin) {
      this.testService.getAllTests().subscribe({
        next: (tests) => {
          this.tests.set(tests);
          this.loading.set(false);
          this.tryAutoStartRequestedTest(tests);
        },
        error: (error) => {
          this.snackBar.open('Error loading tests', 'Close', { duration: 3000 });
          this.loading.set(false);
          this.tryAutoStartRequestedTest([]);
        }
      });
    } else {
      const tests$ = this.testKind === 'mains'
        ? this.testService.getMainsTests(this.optionalSubjectFilter, false, this.paperFilter)
        : this.testService.getUpcomingTests();
      tests$.subscribe({
        next: (tests) => {
          this.tests.set(tests);
          this.loading.set(false);
          this.tryAutoStartRequestedTest(tests);
        },
        error: (error) => {
          this.snackBar.open('Error loading tests', 'Close', { duration: 3000 });
          this.loading.set(false);
          this.tryAutoStartRequestedTest([]);
        }
      });
    }
  }

  get isEssayList(): boolean {
    return this.paperFilter.trim().toLocaleLowerCase() === 'essay';
  }

  get testsPageTitle(): string {
    const paper = this.paperFilter.trim();
    if (paper) return `${paper} Tests`;
    if (this.optionalSubjectFilter) return this.optionalSubjectFilter;
    return this.testKind === 'mains' ? 'Mains Tests' : 'Prelims Tests';
  }

  testSubjectLabel(test: any): string {
    return test?.optionalSubject?.trim()
      || test?.subject?.trim()
      || test?.paper?.trim()
      || this.optionalSubjectFilter
      || '';
  }

  viewQuestions(test: any): void {
    if (!this.canStartTest(test) && !test.submitted) {
      this.snackBar.open('Questions are available during the test window', 'Close', { duration: 3000 });
      return;
    }
    this.essayDialogTest = test;
    this.essayQuestions = Array.isArray(test.questions) ? test.questions : [];
    this.essayDialogRef = this.dialog.open(this.essayQuestionsDialog, {
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'essay-action-dialog'
    });
  }

  questionText(question: { questionText?: string; questionTextHi?: string }): string {
    const hindi = localStorage.getItem('preferredLanguage') === 'hi';
    return (hindi ? question.questionTextHi : question.questionText) || question.questionText || question.questionTextHi || '';
  }

  canDownloadQuestionPaper(test: any): boolean {
    return !!(test?.questionPaperPDF || test?.questionPaperPDFHi);
  }

  downloadQuestionPaper(test: any): void {
    if (!this.canStartTest(test) && !this.isTestExpired(test) && !test.submitted) {
      this.snackBar.open('Only available during the test window', 'Close', { duration: 3000 });
      return;
    }
    const hindi = localStorage.getItem('preferredLanguage') === 'hi';
    const hasHindiQuestions = Array.isArray(test.questions)
      && test.questions.some((question: any) => typeof question?.questionTextHi === 'string' && question.questionTextHi.trim());
    const url = hindi
      ? (test.questionPaperPDFHi || (hasHindiQuestions ? '' : test.questionPaperPDF))
      : (test.questionPaperPDF || test.questionPaperPDFHi);
    if (url) {
      window.open(url, '_blank');
      return;
    }
    this.downloadPdf(test._id, hindi ? 'hi' : 'en');
  }

  submitEssayAnswer(test: any): void {
    if (test.submitted) {
      this.snackBar.open('Answer already submitted', 'Close', { duration: 3000 });
      return;
    }
    if (!this.canStartTest(test)) {
      this.snackBar.open('Answer submission is available during the test window', 'Close', { duration: 3000 });
      return;
    }
    this.essayDialogTest = test;
    this.essaySelectedFile = null;
    this.essaySelectedLanguage = '';
    this.essayDialogRef = this.dialog.open(this.essaySubmissionDialog, {
      width: '520px',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      disableClose: true,
      panelClass: 'essay-action-dialog'
    });
  }

  selectEssayPdf(language: 'en' | 'hi'): void {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.pdf,application/pdf';
    fileInput.onchange = (event: Event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (file && file.type === 'application/pdf') {
        this.essaySelectedFile = file;
        this.essaySelectedLanguage = language;
        this.changeDetector.detectChanges();
      } else {
        this.snackBar.open('Please select a PDF file', 'Close', { duration: 3000 });
      }
    };
    fileInput.click();
  }

  clearEssayPdf(): void {
    this.essaySelectedFile = null;
    this.essaySelectedLanguage = '';
  }

  confirmEssayPdfSubmit(): void {
    if (!this.essaySelectedFile || !this.essayDialogTest) {
      this.snackBar.open('Please select a PDF file', 'Close', { duration: 3000 });
      return;
    }
    this.tests.update(tests => tests.map(item =>
      item._id === this.essayDialogTest._id ? { ...item, submitted: true } : item
    ));
    this.snackBar.open('Answer submitted', 'Close', { duration: 3000 });
    this.closeEssayDialogs();
  }

  closeEssayDialogs(): void {
    this.essayDialogRef?.close();
    this.essayDialogRef = undefined;
    this.essayDialogTest = null;
    this.essayQuestions = [];
    this.essaySelectedFile = null;
    this.essaySelectedLanguage = '';
  }

  private tryAutoStartRequestedTest(tests: any[]): void {
    if (!this.requestedStartTestId || this.requestedStartHandled) return;
    this.requestedStartHandled = true;

    if (this.testKind === 'mains' && !this.requestedStartFromSeries) {
      return;
    }

    const test = tests.find(item => item._id === this.requestedStartTestId);
    if (test) {
      this.showTestRules(test, this.requestedStartFromSeries);
      return;
    }

    this.autoStartTestSubscription = this.testService.getTestById(this.requestedStartTestId).subscribe({
      next: requestedTest => this.showTestRules(requestedTest, this.requestedStartFromSeries),
      error: error => {
       console.error('Unable to load the Test Center exam.', error);
       this.snackBar.open(error.error?.message || 'Unable to open this exam. Please try again.', 'Close', { duration: 5000 });
      }
    });
  }

  openCreateTestDialog(test?: any) {
    // const dialogRef = this.dialog.open(CreateTestDialogComponent, {
    //   width: '90vw',
    //   maxWidth: '1200px',
    //   height: '90vh',
    //   maxHeight: '800px',
    //   panelClass: 'create-test-dialog-panel',
    //   autoFocus: false,
    //   data: { test: test || null }
    // });

    // dialogRef.afterClosed().subscribe(result => {
    //   if (result) {
    //     this.loadTests();
    //   }
    // });
  }

  editTest(test: any) {
    // this.openCreateTestDialog(test);
  }

  deleteTest(testId: string) {
    if (confirm('Are you sure you want to delete this test? This will also delete all associated results.')) {
      this.testService.deleteTest(testId).subscribe({
        next: () => {
          this.snackBar.open('Test deleted successfully', 'Close', { duration: 3000 });
          this.loadTests();
        },
        error: (error) => {
          this.snackBar.open('Error deleting test: ' + error.error?.message, 'Close', { duration: 3000 });
        }
      });
    }
  }

  // canStartTest(test: any): boolean {
  //   if (!test.startTime) return false;
  //   const now = new Date();
  //   const startTime = new Date(test.startTime);
  //   const endTime = new Date(startTime.getTime() + (test.duration || 0) * 60000);
  //   return now >= startTime && now <= endTime;
  // }

  canStartTest(test: any): boolean {
    if (this.isTestExpired(test)) return false;
    if (test.canTake) return true;
    if (!test.startTime || !test.endTime) return false;
    const now = new Date();
    const startTime = new Date(test.startTime);
    const endTime = new Date(test.reopenUntil || test.endTime);
    if (test.reopened || test.reopenUntil) return now <= endTime;
    return now >= startTime && now <= endTime;
  }

  isTestExpired(test: any): boolean {
    return isTestExpired(test, this.now);
  }

  showTestRules(test: any, availabilityConfirmed = false) {
    if (this.testKind === 'mains') {
      return;
    }
    if (availabilityConfirmed || this.canStartTest(test)) {
      this.selectedTest = test;
      this.selectedTestAvailabilityConfirmed = availabilityConfirmed;
      this.showRulesModal = true;
      this.rulesDialogRef = this.openModal(this.rulesDialog);
      this.showIntroPage = false; // Start with rules page
      this.agreeToRules = false;
      this.agreeToIntro = false;
      this.rulesLanguage = localStorage.getItem('preferredLanguage') === 'hi' ? 'hindi' : 'english';
    } else {
      const now = new Date();
      const startTime = new Date(test.startTime);
      if (now < startTime) {
        this.snackBar.open('Test has not started yet', 'Close', { duration: 3000 });
      } else {
        this.snackBar.open('Test has already ended', 'Close', { duration: 3000 });
      }
    }
  }

  cancelStartTest() {
    this.rulesDialogRef?.close();
    this.rulesDialogRef = undefined;
    this.showRulesModal = false;
    this.showIntroPage = false;
    this.selectedTest = null;
    this.selectedTestAvailabilityConfirmed = false;
    this.agreeToRules = false;
    this.agreeToIntro = false;
  }

  proceedToIntroPage() {
    if (this.agreeToRules && this.selectedTest) {
      this.showIntroPage = true;
    }
  }

  backToRules() {
    this.showIntroPage = false;
  }

  proceedToTest() {
    if (this.agreeToIntro && this.selectedTest) {
      this.rulesDialogRef?.close();
      this.rulesDialogRef = undefined;
      this.showRulesModal = false;
      this.showIntroPage = false;
      this.startTest(this.selectedTest, this.selectedTestAvailabilityConfirmed);
      this.selectedTest = null;
      this.selectedTestAvailabilityConfirmed = false;
      this.agreeToRules = false;
      this.agreeToIntro = false;
    }
  }

  startTest(test: any, availabilityConfirmed = false) {
    if (this.testKind === 'mains') {
      return;
    }
    if (availabilityConfirmed || this.canStartTest(test)) {
      this.router.navigate(['/take-test', test._id]);
    }
  }

  viewResults(testId: string) {
    this.router.navigate(['/prelims-results'], { queryParams: { testId } });
  }

  viewIntroduction(test: any) {
    this.introductionTest = test;
    this.rulesLanguage = localStorage.getItem('preferredLanguage') === 'hi' ? 'hindi' : 'english';
    this.showIntroductionModal = true;
    this.introductionDialogRef = this.openModal(this.introductionDialog);
  }

  closeIntroduction() {
    this.introductionDialogRef?.close();
    this.introductionDialogRef = undefined;
    this.showIntroductionModal = false;
    this.introductionTest = null;
  }

  private openModal(template: TemplateRef<unknown>): MatDialogRef<unknown> {
    return this.dialog.open(template, {
      width: '100vw',
      height: '100dvh',
      maxWidth: '100vw',
      maxHeight: '100dvh',
      panelClass: 'live-test-modal-pane',
      hasBackdrop: false,
      disableClose: true,
      autoFocus: false
    });
  }

  getIntroContent(test: any): string {
    let content: string;
    if (this.rulesLanguage === 'hindi') {
      content = test?.introPageHi || test?.introPage || '';
    } else {
      content = test?.introPage || test?.introPageHi || '';
    }
    const questionCount = Array.isArray(test?.questionUids)
      ? test.questionUids.length
      : Array.isArray(test?.questions)
        ? test.questions.length
        : 0;
    return content.replace(/\{\{questionCount\}\}/g, String(questionCount));
  }

  getQuestionPaperInstructions(test: any): QuestionPaperInstructions | null {
    const language = this.rulesLanguage === 'hindi' ? 'hi' : 'en';
    return test?.questionPaperInstructions?.[language] || null;
  }

  isQuestionPaperInstructionsAlreadyIncluded(test: any, instructions: QuestionPaperInstructions): boolean {
    const introduction = this.getHtmlText(this.getIntroContent(test));
    const paperInstructions = this.getHtmlText(String(instructions.html || ''));
    return !!introduction && !!paperInstructions && introduction === paperInstructions;
  }

  private getHtmlText(html: string): string {
    const container = document.createElement('div');
    container.innerHTML = html;
    return (container.textContent || '').replace(/\s+/g, ' ').trim();
  }

  formatInstructionLabel(label: string): string {
    return label.startsWith('(') ? label : `${label}.`;
  }

  // PDF Download functionality
  downloadPdf(testId: string, type: 'en' | 'hi') {
    this.pdfDownloading.set(testId);
    
    const languageText = type === 'en' ? 'English' : 'Hindi';
    
    // Find the test to get the title for the filename
    const test = this.tests().find(t => t._id === testId);
    const testTitle = test?.title || 'test';
    
    this.testService.downloadQuestionPaperPdf(testId, type).subscribe({
      next: (response: any) => {
        if (response.success && response.base64) {
          this.downloadBase64Pdf(
            response.base64, 
            response.fileName || `question-paper-${testId}-${type}.pdf`,
            testTitle
          );
          this.snackBar.open(`${languageText} PDF downloaded successfully!`, 'Close', { duration: 3000 });
        } else {
          this.snackBar.open('Failed to generate PDF', 'Close', { duration: 3000 });
        }
        this.pdfDownloading.set(null);
      },
      error: (error) => {
        console.error('Error downloading PDF:', error);
        this.snackBar.open(`Error downloading ${languageText} PDF: ${error.error?.message || 'Unknown error'}`, 'Close', { duration: 3000 });
        this.pdfDownloading.set(null);
      }
    });
  }

  private downloadBase64Pdf(base64Data: string, fileName: string, testTitle: string) {
    try {
      // Decode base64 string
      const byteCharacters = atob(base64Data);
      const byteNumbers = new Array(byteCharacters.length);
      
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: 'application/pdf' });
      
      // Create download link
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      
      // Add a descriptive title as data attribute for accessibility
      link.setAttribute('data-test-title', testTitle);
      
      // Trigger download
      document.body.appendChild(link);
      link.click();
      
      // Cleanup
      setTimeout(() => {
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      }, 100);
      
    } catch (error) {
      console.error('Error processing PDF data:', error);
      this.snackBar.open('Error processing PDF file', 'Close', { duration: 3000 });
    }
  }
}