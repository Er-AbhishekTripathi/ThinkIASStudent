import { Component } from '@angular/core';
import { LiveTestComponent } from './live-test.component';

@Component({
  selector: 'app-essay-live-test',
  standalone: true,
  imports: [LiveTestComponent],
  template: '<app-live-test></app-live-test>'
})
export class EssayLiveTestComponent {}
