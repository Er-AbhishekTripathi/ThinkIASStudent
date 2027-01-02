import { Component, Input, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { environment } from '../../../../environment/environment';
import { TranslatePipe } from '../../i18n/translate.pipe';
import { LanguageService } from '../../i18n/language.service';
import { RichViewComponent } from '../../../rich-editor/rich-view.component';

@Component({
  selector: 'app-test-series-schedule',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, RichViewComponent],
  templateUrl: './test-series-schedule.component.html',
  styleUrl: './test-series-schedule.component.css'
})
export class TestSeriesScheduleComponent implements OnInit, OnDestroy {
  @Input() kind: 'pre'|'mains' = 'pre';
  readonly language = inject(LanguageService);
  private http = inject(HttpClient);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  series: any[] = []; error = '';
  optionalSubject = '';
  search='';status='all';loading=true;
  private timer: ReturnType<typeof setInterval> | null = null;
  private queryParamsSubscription?: Subscription;
  private seriesRequest?: Subscription;
  now = Date.now();
  state(item:any){
    const now = new Date(this.now);
    const startDate = new Date(item.startDate);
    const endDate = new Date(item.endDate);
    const isBefore = (date: Date) => date.getFullYear() < now.getFullYear() ||
      (date.getFullYear() === now.getFullYear() && date.getMonth() < now.getMonth()) ||
      (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() < now.getDate());
    const isAfter = (date: Date) => date.getFullYear() > now.getFullYear() ||
      (date.getFullYear() === now.getFullYear() && date.getMonth() > now.getMonth()) ||
      (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() > now.getDate());
    return isAfter(startDate) ? 'upcoming' : isBefore(endDate) ? 'completed' : 'available';
  }
  get filtered(){
    return this.series.filter(item=>{
      const itemState = this.state(item);
      return (this.status === 'all' || itemState === this.status) &&
        [item.name,item.nameHi,item.nameHindi,item.description,item.descriptionHi,item.descriptionHindi].join(' ').toLowerCase().includes(this.search.toLowerCase());
    });
  }
  seriesText(item:any, field:'name'|'description'|'intro'):string {
    const hindi = item?.[`${field}Hi`] ?? item?.[`${field}Hindi`];
    const content = this.language.content(item?.[field], hindi);
    if (field !== 'intro') return content;
    const questionCount = item?.testDates?.find((slot: any) => Array.isArray(slot?.exam?.questionUids))
      ?.exam?.questionUids?.length ?? 0;
    return content.replace(/\{\{questionCount\}\}/g, String(questionCount));
  }
  testTitle(test:any):string {
    return this.language.content(test?.exam?.title, test?.exam?.titleHi ?? test?.exam?.titleHindi);
  }
  displayStartTime(value: unknown): string {
    if (typeof value !== 'string' || !value.trim()) return '09:00 AM';
    const time = value.trim();
    const twelveHourTime = time.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
    if (twelveHourTime) {
      return `${String(Number(twelveHourTime[1]) % 12 || 12).padStart(2, '0')}:${twelveHourTime[2]} ${twelveHourTime[3].toUpperCase()}`;
    }

    const twentyFourHourTime = time.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!twentyFourHourTime) return time;
    const hour = Number(twentyFourHourTime[1]);
    const minute = Number(twentyFourHourTime[2]);
    if (hour > 23 || minute > 59) return time;
    const period = hour >= 12 ? 'PM' : 'AM';
    return `${String(hour % 12 || 12).padStart(2, '0')}:${twentyFourHourTime[2]} ${period}`;
  }
  countdown(start:string){const ms=Math.max(0,+new Date(start)-this.now);const s=Math.floor(ms/1000);const d=Math.floor(s/86400),h=Math.floor((s%86400)/3600),m=Math.floor((s%3600)/60),sec=s%60;return d?`${d}d ${h}h ${m}m`:`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;}
  slotStart(test:any){ if (test.exam?.startTime) return test.exam.startTime; const date=new Date(test.date); const [h,m]=String(test.time||'09:00').split(':').map(Number); date.setHours(h||0,m||0,0,0); return date.toISOString(); }
  hasQuestions(test:any){ return !!(test.exam?.questionUids?.length); }
  waiting(test:any){ return !!(test.window?.waiting || (!test.result && +new Date(this.slotStart(test)) > this.now)); }
  isToday(test:any){ const d=new Date(test.date); const n=new Date(this.now); return d.getFullYear()===n.getFullYear() && d.getMonth()===n.getMonth() && d.getDate()===n.getDate(); }
  canStart(test:any){return !!(test.exam && this.hasQuestions(test) && !test.result && test.window?.canTake);}
  mainsSeriesActionWindow(test: any): boolean {
    if (this.kind !== 'mains') return false;
    const start = +new Date(this.slotStart(test));
    const end = +new Date(test.window?.endTime || test.exam?.endTime || '');
    const now = this.now;
    if (!Number.isFinite(start) || !Number.isFinite(end)) return !!test.window?.canTake;
    return !test.result && now >= start && now <= end;
  }
  mainsSeriesSubmitDisabled(test: any): boolean {
    if (test.result) return true;
    if (!this.mainsSeriesActionWindow(test)) return true;
    return false;
  }
  startExam(test:any){
    if (this.kind === 'mains') {
      if (test.exam?._id) {
        this.router.navigate(['/mains-mentorship'], {
          queryParams: this.optionalSubject ? { optionalSubject: this.optionalSubject } : undefined
        });
      }
      return;
    }
    if (!test.exam?._id) return;
    this.router.navigate(['/take-test', test.exam._id]);
  }
  openMainsSeriesTest(test: any, item: any): void {
    this.router.navigate(['/mains-mentorship'], {
      queryParams: item?.optionalSubject
        ? { optionalSubject: item.optionalSubject }
        : undefined
    });
  }
  downloadMainsSeriesPaper(test: any, item: any): void {
    const url = test?.exam?.questionPaperPDFHi || test?.exam?.questionPaperPDF ||
      test?.exam?.questionPaperPDFEn;
    if (url) {
      window.open(url, '_blank');
      return;
    }
    this.openMainsSeriesTest(test, item);
  }
  viewResult(test:any){ this.router.navigate(['/result-detail', test.result._id], { queryParams: { testId: test.exam._id } }); }
  get pageTitle(): string {
    return this.optionalSubject
      ? `${this.optionalSubject} Test Series`
      : this.kind === 'pre' ? 'Prelims Test Series' : 'Mains Test Series';
  }
  ngOnInit() {
    this.kind=this.route.snapshot.data['kind'] || this.kind;
    this.timer = setInterval(() => this.now = Date.now(), 1000);
    this.queryParamsSubscription = this.route.queryParamMap.subscribe(params => {
      this.optionalSubject = params.get('optionalSubject')?.trim() || '';
      this.loadSeries();
    });
  }
  private loadSeries(): void {
    this.seriesRequest?.unsubscribe();
    this.loading = true;
    this.error = '';
    const params: Record<string, string> = this.optionalSubject
      ? { optionalSubject: this.optionalSubject }
      : {};
    this.seriesRequest = this.http.get<any>(
      `${environment.apiUrl}/${this.kind === 'pre' ? 'prelims' : 'mains'}-ts/student/all`,
      { params }
    ).subscribe({
      next: response => { this.series = response.data; this.loading = false; },
      error: error => {
        this.loading = false;
        if (error.status === 403) this.error = error.error?.message || 'Plan access required.';
        else this.error = this.language.hindi ? 'टेस्ट का कार्यक्रम लोड नहीं हुआ।' : 'Unable to load the test schedule.';
      }
    });
  }
  ngOnDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.queryParamsSubscription?.unsubscribe();
    this.seriesRequest?.unsubscribe();
  }
}
