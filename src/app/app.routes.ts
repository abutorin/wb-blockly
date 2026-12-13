import { Routes } from '@angular/router';
import { BlocklyComponent } from './block-schema/block-schema.component';
import { ManualPageComponent } from './manual-page/manual-page.component';

export const routes: Routes = [
  { path: 'editor', component: BlocklyComponent },
  { path: 'manual', component: ManualPageComponent },
  { path: '', redirectTo: 'editor', pathMatch: 'full' },
  { path: '**', redirectTo: 'editor' },
];
