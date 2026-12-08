import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, forkJoin, of, tap, throwError } from 'rxjs';
import { environment } from '../../../environment/environment';
import { initializeApp, getApps } from 'firebase/app';
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';

export interface StudentNotification { titleHindi?: string; bodyHindi?: string; _id: string; title: string; body: string; link?: string; type: string; isRead: boolean; createdAt: string; }

@Injectable({ providedIn: 'root' })
export class NotificationService {
  readonly notifications = signal<StudentNotification[]>([]);
  readonly unread = signal(0);
  private refreshTimer?: ReturnType<typeof setInterval>;
  constructor(private readonly http: HttpClient) {}
  startPolling() {
    if (!this.refreshTimer) this.refreshTimer = setInterval(() => this.load(), 15000);
  }
  stopPolling() {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    this.refreshTimer = undefined;
  }
  clear() {
    this.notifications.set([]);
    this.unread.set(0);
  }
  load() {
    this.http.get<{ data: StudentNotification[] }>(`${environment.apiUrl}/notifications`).subscribe({ next: ({ data }) => {
      const notifications = Array.isArray(data) ? data.map(item => {
        const title = this.toPlainText(item.title) || 'Update';
        const titleHindi = this.toPlainText(item.titleHindi);
        const body = this.toPlainText(item.body);
        const bodyHindi = this.toPlainText(item.bodyHindi);
        return {
          ...item,
          title,
          titleHindi: titleHindi || undefined,
          body: body || (item.link ? 'Open to view this update.' : ''),
          bodyHindi: bodyHindi || (item.link ? 'इस अपडेट को देखने के लिए खोलें।' : undefined)
        };
      }) : [];
      this.notifications.set(notifications);
      this.unread.set(notifications.filter(item => !item.isRead).length);
    }});
  }

  private toPlainText(value?: string): string {
    if (!value) return '';
    const text = value
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(?:p|div|li|h[1-6]|tr|blockquote)>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&apos;|&#39;/gi, "'")
      .replace(/&#(\d+);/g, (_entity, code: string) => {
        const point = Number(code);
        return point <= 0x10ffff ? String.fromCodePoint(point) : '';
      })
      .replace(/&#x([0-9a-f]+);/gi, (_entity, code: string) => {
        const point = Number.parseInt(code, 16);
        return point <= 0x10ffff ? String.fromCodePoint(point) : '';
      })
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return /^https?:\/\/\S+$/i.test(text) ? '' : text;
  }

  markRead(item: StudentNotification) {
    if (!item.isRead) this.http.patch(`${environment.apiUrl}/notifications/${item._id}/read`, {}).subscribe(() => this.load());
  }
  markAllRead() {
    return this.http.patch(`${environment.apiUrl}/notifications/read-all`, {}).pipe(
      catchError(error => {
        if (error.status !== 404) return throwError(() => error);
        const unread = this.notifications().filter(item => !item.isRead);
        if (!unread.length) return of(null);
        return forkJoin(unread.map(item =>
          this.http.patch(`${environment.apiUrl}/notifications/${item._id}/read`, {})
        ));
      }),
      tap(() => {
        this.notifications.update(items => items.map(item => ({ ...item, isRead: true })));
        this.unread.set(0);
      })
    );
  }
  async enablePush() {
    if (!await isSupported()) throw new Error('Push notifications are not supported in this browser.');
    if (!environment.firebase.apiKey || !environment.firebaseVapidKey) throw new Error('Firebase web configuration is missing.');
    if (await Notification.requestPermission() !== 'granted') throw new Error('Notification permission was not granted.');
    const app = getApps()[0] || initializeApp(environment.firebase);
    const messaging = getMessaging(app);
    const encodedConfig = btoa(JSON.stringify(environment.firebase));
    const serviceWorkerRegistration = await navigator.serviceWorker.register(`/firebase-messaging-sw.js?config=${encodeURIComponent(encodedConfig)}`);
    const token = await getToken(messaging, { vapidKey: environment.firebaseVapidKey, serviceWorkerRegistration });
    await this.http.post(`${environment.apiUrl}/notifications/device-token`, { token, platform: 'web', language: localStorage.getItem('preferredLanguage') === 'hi' ? 'hi' : 'en' }).toPromise();
    onMessage(messaging, () => this.load());
  }
}
