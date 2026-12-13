import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MarkdownComponent } from 'ngx-markdown';

@Component({
  selector: 'app-manual-page',
  imports: [MarkdownComponent, RouterLink],
  templateUrl: './manual-page.component.html',
  styleUrl: './manual-page.component.css',
})
export class ManualPageComponent {}
