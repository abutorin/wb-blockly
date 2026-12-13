import { Component, input } from '@angular/core';

export type IconName =
  | 'menu'
  | 'folder'
  | 'download'
  | 'cloud-down'
  | 'cloud-up'
  | 'code'
  | 'devices'
  | 'help'
  | 'copy'
  | 'plus'
  | 'check';

@Component({
  selector: 'app-icon',
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      @switch (name()) {
        @case ('menu') {
          <path d="M4 6h16M4 12h16M4 18h16" />
        }
        @case ('folder') {
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
        }
        @case ('download') {
          <path d="M12 3v12" />
          <path d="m7 10 5 5 5-5" />
          <path d="M4 21h16" />
        }
        @case ('cloud-down') {
          <path d="M12 13v8" />
          <path d="m8 17 4 4 4-4" />
          <path d="M20 16.5a4.5 4.5 0 0 0-1-8.9A6 6 0 0 0 7 8.5a4.5 4.5 0 0 0 1 8" />
        }
        @case ('cloud-up') {
          <path d="M12 21v-8" />
          <path d="m8 17 4-4 4 4" />
          <path d="M20 16.5a4.5 4.5 0 0 0-1-8.9A6 6 0 0 0 7 8.5a4.5 4.5 0 0 0 1 8" />
        }
        @case ('code') {
          <path d="m8 9-3 3 3 3" />
          <path d="m16 9 3 3-3 3" />
        }
        @case ('devices') {
          <rect x="4" y="4" width="16" height="12" rx="1" />
          <path d="M9 20h6M12 16v4" />
        }
        @case ('help') {
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9a2.5 2.5 0 1 1 3.7 2.2c-.7.4-1.2.9-1.2 1.8" />
          <path d="M12 17h.01" />
        }
        @case ('copy') {
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
        }
        @case ('plus') {
          <path d="M12 5v14M5 12h14" />
        }
        @case ('check') {
          <path d="m20 6-11 11-5-5" />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
  `,
})
export class IconComponent {
  readonly name = input.required<IconName>();
  readonly size = input(18);
}
