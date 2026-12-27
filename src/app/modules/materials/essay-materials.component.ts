import { Component } from '@angular/core';
import { MaterialsComponent } from './materials.component';

@Component({
  selector: 'app-essay-materials',
  standalone: true,
  imports: [MaterialsComponent],
  template: '<app-materials></app-materials>'
})
export class EssayMaterialsComponent {}
