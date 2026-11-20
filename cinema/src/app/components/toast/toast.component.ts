import { Component, inject } from '@angular/core';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-toast',
  template: `
    <div class="fixed top-4 left-3 right-3 sm:left-auto sm:right-5 z-50 flex flex-col gap-2.5 sm:max-w-sm sm:w-full pointer-events-none">
      @for (toast of toastServicio.toasts(); track toast.id) {
        <div
          class="pointer-events-auto px-4 py-3 rounded-lg bg-cinema-elevated/95 backdrop-blur-md border border-white/10 shadow-elevated flex items-start justify-between gap-3 text-xs transition-all duration-200 border-l-2"
          [class.border-l-amber-500]="toast.tipo === 'retro'"
          [class.border-l-emerald-500]="toast.tipo === 'exito'"
          [class.border-l-red-500]="toast.tipo === 'error'"
          [class.border-l-sky-400]="toast.tipo === 'info'"
        >
          <div class="flex items-start gap-2.5 min-w-0">
            @if (toast.tipo === 'exito') {
              <span class="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400 shrink-0 mt-0.5">OK</span>
            } @else if (toast.tipo === 'error') {
              <span class="font-mono text-[10px] font-semibold uppercase tracking-wider text-red-400 shrink-0 mt-0.5">Error</span>
            } @else if (toast.tipo === 'info') {
              <span class="font-mono text-[10px] font-semibold uppercase tracking-wider text-sky-400 shrink-0 mt-0.5">Info</span>
            } @else {
              <span class="font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-400 shrink-0 mt-0.5">Aviso</span>
            }
            <span class="text-cinema-text leading-relaxed">{{ toast.texto }}</span>
          </div>

          <button
            type="button"
            (click)="toastServicio.remover(toast.id)"
            class="text-cinema-muted hover:text-cinema-text font-mono text-xs ml-1 cursor-pointer shrink-0 transition-colors"
            title="Cerrar notificación"
          >
            ×
          </button>
        </div>
      }
    </div>
  `
})
export class ToastComponent {
  readonly toastServicio = inject(ToastService);
}
