import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';

import { AppComponent } from './app.component';
import { BlocklyComponent } from './block-schema/block-schema.component';
import { ManualPageComponent } from "./manual-page/manual-page.component";
import { ButtonModule } from 'primeng/button';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { FormsModule } from '@angular/forms';
import { SplitterModule } from 'primeng/splitter';
import { HttpClientModule, HttpClient } from '@angular/common/http';
import { ScrollPanelModule } from 'primeng/scrollpanel';
import { ClipboardModule } from 'ngx-clipboard';
import { ToastModule } from 'primeng/toast';
import {MessageService} from 'primeng/api';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { MenubarModule } from 'primeng/menubar';
import { AccordionModule } from 'primeng/accordion';
import { ToolbarModule } from 'primeng/toolbar';
import { OverlayPanelModule } from 'primeng/overlaypanel';
import { TableModule } from 'primeng/table';
import { InputTextModule } from 'primeng/inputtext';
import { FileUploadModule } from 'primeng/fileupload';
import { MqttModule } from 'ngx-mqtt';
import { InputNumberModule } from 'primeng/inputnumber';
import { AppRoutingModule } from './app-routing.module';
import { MarkdownModule } from 'ngx-markdown';


@NgModule({
  declarations: [
    AppComponent,
    BlocklyComponent,
    ManualPageComponent,
  ],
  imports: [
    BrowserModule,
    FormsModule,
    SplitterModule,
    MenubarModule,
    ToastModule,
    BrowserAnimationsModule,
    ClipboardModule,
    ButtonModule,
    ScrollPanelModule,
    InputTextareaModule,
    HttpClientModule,
    OverlayPanelModule,
    ToolbarModule,
    InputTextModule,
    TableModule,
    FileUploadModule,
    InputNumberModule,
    AccordionModule,
    MqttModule.forRoot({connectOnCreate: false}),
    MarkdownModule.forRoot({ loader: HttpClient }),
    AppRoutingModule
  ],
  providers: [MessageService],
  bootstrap: [AppComponent],
  exports: [BlocklyComponent, ManualPageComponent, ButtonModule]
})
export class AppModule { }
