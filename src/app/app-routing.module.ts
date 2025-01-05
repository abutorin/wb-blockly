
import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router'; // CLI imports router
import { BlocklyComponent } from './block-schema/block-schema.component';
import { ManualPageComponent } from "./manual-page/manual-page.component";


const routes: Routes = [
  { path: 'editor', component: BlocklyComponent },
  { path: 'manual', component: ManualPageComponent },
  { path: '',   redirectTo: '/editor', pathMatch: 'full' }
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule { }

