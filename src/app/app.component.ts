import { HeaderComponent } from './modules/homepage/header/header.component';
import { PublicFooterComponent } from './shared/components/public-footer/public-footer.component';
import { LanguageToggleComponent } from './shared/i18n/language-toggle.component';
import { TranslatePipe } from './shared/i18n/translate.pipe';
import { Component, inject, signal, computed, ViewChild, OnInit, OnDestroy, AfterViewChecked, HostListener, ElementRef } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet, NavigationEnd } from '@angular/router';
import { CommonModule } from '@angular/common';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatSidenavModule, MatSidenav } from '@angular/material/sidenav';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatBadgeModule } from '@angular/material/badge';
import { filter, Subscription } from 'rxjs';
import { AuthService } from './shared/services/auth.service';
import { FullscreenService } from './shared/services/fullscreen.service';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { NotificationService, StudentNotification } from './shared/services/notification.service';
import { ProctoringService } from './shared/services/proctoring.service';
import { MenuItem } from './core/models/user.model';

// Define user interface locally
interface User {
  _id: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  type: string;
  createdAt: string;
  updatedAt: string;
  __v: number;
  image?: string | null;
  profileImage?: string | null;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [HeaderComponent, PublicFooterComponent, LanguageToggleComponent, TranslatePipe, 
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatToolbarModule,
    MatButtonModule,
    MatSidenavModule,
    MatListModule,
    MatIconModule,
    MatTooltipModule,
    MatBadgeModule
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit, OnDestroy, AfterViewChecked {
  readonly proctoring = inject(ProctoringService);
  recordingError = '';
  async retryRecording() {
    this.recordingError = '';
    try { await this.proctoring.finish(); }
    catch { this.recordingError = 'Recording upload failed. Keep this page open and retry.'; }
  }
  title = 'ThinkCivil IAS';
  authService = inject(AuthService);
  fullscreenService = inject(FullscreenService);
  router = inject(Router);
  breakpointObserver = inject(BreakpointObserver);
  notificationService = inject(NotificationService);
  
  @ViewChild('sidenav') sidenav!: MatSidenav;
  @ViewChild('profileContainer') profileContainer!: ElementRef;
  @ViewChild('notificationContainer') notificationContainer!: ElementRef;
  @ViewChild('shellPreview') shellPreview?: ElementRef<HTMLVideoElement>;
  
  currentRoute = signal('');
  standalonePublicPage = computed(() => {
    const segment = this.firstPathSegment(this.currentRoute() || this.router.url);
    return !segment || ['homepage', 'integrated-program', 'landing-page'].includes(segment);
  });
  publicLayout = computed(() => ['careers-page', 'programs', 'program', 'program-faqs', 'terms', 'payment-policies'].includes(this.firstPathSegment(this.currentRoute() || this.router.url)));
  navMenuItems = computed(() => this.authService.menuItems().map(item => {
    if (!item.children) return item;
    if (item.name === 'Mains Examination') {
      const pathByName: Record<string, string> = {
        'mains test': '/mains-mentorship',
        'daily answer writing': '/mains-mentorship-essay-answer-writing',
        'answer writing': '/mains-mentorship-essay-answer-writing',
        'daily answer evaluation': '/mains-mentorship-results',
        'answer evaluation': '/mains-mentorship-results',
        'results': '/mains-mentorship-results',
        'study materials': '/mains-mentorship-study-materials',
        'resources / study notes': '/mains-mentorship-study-materials',
        'mentorship sessions': '/mains-mentorship-sessions',
        'live test': '/mentorship-live-test'
      };
      const pathByLegacyPath: Record<string, string> = {
        'mains-exam-tests': '/mains-mentorship',
        'mains-tests': '/mains-mentorship',
        'mains-exam-answer-writing': '/mains-mentorship-essay-answer-writing',
        'mains-essay-answer-writing': '/mains-mentorship-essay-answer-writing',
        'student-answer-writing': '/mains-mentorship-essay-answer-writing',
        'mains-exam-results': '/mains-mentorship-results',
        'mains-results': '/mains-mentorship-results',
        'mains-exam-materials': '/mains-mentorship-study-materials',
        'mains-materials': '/mains-mentorship-study-materials',
        'mains-exam-sessions': '/mains-mentorship-sessions',
        'mains-session': '/mains-mentorship-sessions',
        'mains-exam-live-test': '/mentorship-live-test',
        'live-test': '/mentorship-live-test'
      };
      return {
        ...item,
        children: item.children.map(child => {
          const name = child.name?.trim().toLocaleLowerCase() || '';
          const path = (child.path || '').replace(/^\/+/, '');
          const canonicalPath = pathByName[name] || pathByLegacyPath[path];
          return canonicalPath ? { ...child, path: canonicalPath, queryParams: undefined } : child;
        })
      };
    }
    if (item.name === 'Test Series') {
      const pathByLegacyPath: Record<string, string> = {
        'mains-test-series-materials': '/mains-mentorship-study-materials',
        'mains-test-series-sessions': '/mains-mentorship-sessions',
        'mains-test-series-live-test': '/mentorship-live-test'
      };
      return {
        ...item,
        children: item.children.map(series => {
          if (series.name !== 'Mains Test Series' || !series.children) return series;
          return {
            ...series,
            children: series.children.map(child => {
              const path = (child.path || '').replace(/^\/+/, '');
              const canonicalPath = pathByLegacyPath[path];
              return canonicalPath ? { ...child, path: canonicalPath, queryParams: undefined } : child;
            })
          };
        })
      };
    }
    if (item.name !== 'Essay') return item;

    return {
      ...item,
      children: item.children.map(child => {
        const isEssayTestLink = child.name === 'Mains Test';
        const isEssayMentorshipLink = child.name === 'Mentorship Sessions';
        const isEssayMaterialsLink = child.name === 'Study Materials';
        const isEssayLiveTestLink = child.name === 'Live Test';
        return {
          ...child,
          ...(isEssayTestLink ? { path: '/mains-test-essay', queryParams: undefined } : {}),
          ...(isEssayMentorshipLink ? { path: '/essay-sessions', queryParams: undefined } : {}),
          ...(isEssayMaterialsLink ? { path: '/essay-materials', queryParams: undefined } : {}),
          ...(isEssayLiveTestLink ? { path: '/essay-live-test', queryParams: { paper: 'Essay' } } : {}),
          name: child.name === 'Daily Answer Writing'
            ? 'Answer Writing'
            : child.name === 'Daily Answer Evaluation'
              ? 'Answer Evaluation'
              : child.name
        };
      })
    };
  }));
  isMobile = signal(false);
  sidenavOpen = signal(true);
  showProfileDropdown = signal(false);
  showNotifications = signal(false);
  markingNotificationsRead = signal(false);
  notificationActionMessage = signal('');
  private expandedMenus = signal<Set<string>>(new Set());
  
  private breakpointSubscription!: Subscription;

  constructor() {
    // Track current route
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: NavigationEnd) => {
      if (this.authService.isLoggedIn() && !this.notificationService.notifications().length) this.notificationService.load();
      if (this.authService.isLoggedIn()) this.notificationService.startPolling();
      this.currentRoute.set(event.url);
      if (this.firstPathSegment(event.urlAfterRedirects) === 'dashboard') {
        this.expandedMenus.set(new Set());
      }
      // Close sidenav on mobile after navigation
      if (this.isMobile()) {
        this.closeSidenav();
      }
      // Close profile dropdown on route change
      this.closeProfileDropdown();
    });
  }

  ngOnInit() {
    if (this.authService.isLoggedIn()) {
      this.notificationService.load();
      this.notificationService.startPolling();
      this.authService.refreshUser().subscribe({ error: error => console.error('Unable to refresh navigation:', error) });
    }
    // Watch for screen size changes
    this.breakpointSubscription = this.breakpointObserver
      .observe([
        Breakpoints.Handset,
        Breakpoints.TabletPortrait,
        '(max-width: 768px)'
      ])
      .subscribe(result => {
        const isMobileNow = result.matches;
        this.isMobile.set(isMobileNow);
        
        // Adjust sidenav state based on screen size
        if (isMobileNow) {
          this.closeSidenav();
        } else {
          this.sidenavOpen.set(true);
          if (this.sidenav) {
            this.sidenav.open();
          }
        }
        
        // Close profile dropdown on screen size change
        this.closeProfileDropdown();
      });
  }

  ngAfterViewChecked() {
    const video = this.shellPreview?.nativeElement;
    if (this.proctoring.active() && video) this.proctoring.bindPreview(video);
  }

  toggleNotifications() { this.showNotifications.update(value => !value); }

  markAllNotificationsRead() {
    if (!this.notificationService.unread() || this.markingNotificationsRead()) return;
    this.markingNotificationsRead.set(true);
    this.notificationActionMessage.set('');
    this.notificationService.markAllRead().subscribe({
      next: () => this.notificationActionMessage.set('All notifications marked as read.'),
      error: error => {
        console.error('Could not mark all notifications as read.', error);
        this.notificationActionMessage.set('Could not mark notifications as read. Please try again.');
        this.markingNotificationsRead.set(false);
      },
      complete: () => this.markingNotificationsRead.set(false)
    });
  }

  openNotification(item: StudentNotification) {
    this.notificationService.markRead(item);
    this.showNotifications.set(false);
    if (item.link) {
      this.router.navigateByUrl(item.link).catch(() => this.router.navigate(['/dashboard']));
    }
  }

  enablePush() {
    this.notificationService.enablePush().catch(error => alert(error.message));
  }

  ngOnDestroy() {
    this.notificationService.stopPolling();
    if (this.breakpointSubscription) {
      this.breakpointSubscription.unsubscribe();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    // Close dropdown if clicked outside
    if (this.showProfileDropdown() && 
        this.profileContainer && 
        !this.profileContainer.nativeElement.contains(event.target)) {
      this.closeProfileDropdown();
    }
    if (this.showNotifications() &&
        this.notificationContainer &&
        !this.notificationContainer.nativeElement.contains(event.target)) {
      this.showNotifications.set(false);
    }
  }

  // Get user data directly from localStorage
  getCurrentUser(): User | null {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      try {
        return JSON.parse(userStr);
      } catch (e) {
        console.error('Error parsing user data:', e);
        return null;
      }
    }
    return null;
  }

  // Get user initials for avatar
  getUserInitials(): string {
    const user = this.getCurrentUser();
    if (!user?.fullName) return 'U';
    
    const names = user.fullName.split(' ');
    if (names.length > 1) {
      return (names[0][0] + names[names.length - 1][0]).toUpperCase();
    }
    return user.fullName[0].toUpperCase();
  }

  getProfileImage(): string | null {
    const user = this.getCurrentUser();
    const image = user?.profileImage || user?.image;
    if (!image || image === this.failedProfileImage) return null;

    if (/^(https?:|data:)/i.test(image)) return image;
    if (image.startsWith('//')) return `${window.location.protocol}${image}`;
    if (image.startsWith('/')) return `${window.location.origin}${image}`;
    return image;
  }

  private failedProfileImage: string | null = null;

  onProfileImageError(): void {
    const image = this.getCurrentUser()?.profileImage || this.getCurrentUser()?.image;
    this.failedProfileImage = image || null;
  }

  // Toggle profile dropdown
  toggleProfileDropdown(): void {
    this.showProfileDropdown.update(value => !value);
  }

  // Close profile dropdown
  closeProfileDropdown(): void {
    this.showProfileDropdown.set(false);
  }

  // Get sidenav mode based on screen size
  getSidenavMode(): 'over' | 'side' {
    return this.isMobile() ? 'over' : 'side';
  }

  getMenuIcon(item: MenuItem): string {
    const label = item.name.toLowerCase();
    const iconMap: Record<string, string> = {
      dashboard: 'dashboard',
      home: 'home',
      prelims: 'school',
      mains: 'edit_note',
      result: 'insights',
      test: 'quiz',
      quiz: 'quiz',
      material: 'library_books',
      study: 'menu_book',
      profile: 'person',
      setting: 'settings',
      notification: 'notifications',
      answer: 'rate_review',
      evaluation: 'fact_check',
      tracker: 'track_changes',
      meeting: 'groups'
    };

    const match = Object.keys(iconMap).find(key => label.includes(key));
    return match ? iconMap[match] : item.icon || 'chevron_right';
  }

  // Check if sidenav should be open
  isSidenavOpen(): boolean {
    return this.sidenavOpen();
  }

  // Handle sidenav toggle
  onSidenavToggle(isOpen: boolean) {
    this.sidenavOpen.set(isOpen);
  }

  // Close sidenav
  closeSidenav() {
    this.sidenavOpen.set(false);
    if (this.sidenav) {
      this.sidenav.close();
    }
  }

  // Open sidenav
  openSidenav() {
    this.sidenavOpen.set(true);
    if (this.sidenav) {
      this.sidenav.open();
    }
  }

  // Toggle sidenav
  toggleSidenav() {
    if (this.isMobile()) {
      if (this.sidenavOpen()) {
        this.closeSidenav();
      } else {
        this.openSidenav();
      }
    } else {
      this.sidenavOpen.set(!this.sidenavOpen());
      if (this.sidenav) {
        this.sidenav.toggle();
      }
    }
  }

  // Close sidenav on mobile when clicking a link
  closeSidenavOnMobile() {
    if (this.isMobile()) {
      this.closeSidenav();
    }
  }

  menuKey(item: MenuItem, parent = ''): string {
    return [parent, item.name, item.path].filter(Boolean).join('|');
  }

  toggleMenu(menuName: string, parentMenuName = ''): void {
    this.expandedMenus.update(menus => {
      if (!parentMenuName) {
        return menus.has(menuName) ? new Set() : new Set([menuName]);
      }

      const updated = new Set([...menus].filter(menu => menu === parentMenuName));
      if (!menus.has(menuName)) {
        updated.add(menuName);
      }
      return updated;
    });
  }

  isMenuExpanded(menuName: string): boolean { return this.expandedMenus().has(menuName); }

  // Computed property for route name
  currentRouteName = computed(() => {
    const route = this.currentRoute();
    if (route.includes('/take-test')) return 'Test Session';
    return 'Fullscreen Mode';
  });

  // Show header only for specific fullscreen routes
  showFullscreenHeader(): boolean {
    const route = this.currentRoute();
    return route.includes('/take-test');
  }

  private firstPathSegment(url: string): string {
    return (url || '').split(/[?#]/)[0].split('/').filter(Boolean)[0] || '';
  }

  logout() {
    this.closeProfileDropdown();
    this.notificationService.stopPolling();
    this.notificationService.clear();
    this.authService.logout();
    // Exit fullscreen if active
    if (this.fullscreenService.isFullscreen()) {
      this.fullscreenService.exitFullscreen();
    }
  }
}
