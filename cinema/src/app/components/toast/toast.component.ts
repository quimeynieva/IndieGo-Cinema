import { Component, inject } from '@angular/core';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-toast',
  template: `
    <div class="fixed top-4 left-2 right-2 sm:left-auto sm:right-5 z-50 flex flex-col gap-2.5 sm:max-w-sm sm:w-full pointer-events-none">
      @for (toast of toastServicio.toasts(); track toast.id) {
        <div
          class="pointer-events-auto p-3.5 rounded-lg border shadow-2xl flex items-start justify-between gap-3 font-mono text-xs animate-bounce-short transition-all duration-300"
          [class.bg-retro-surface]="toast.tipo === 'retro'"
          [class.border-retro-mustard]="toast.tipo === 'retro'"
          [class.text-retro-mustard]="toast.tipo === 'retro'"
          [class.shadow-neon-mustard]="toast.tipo === 'retro'"

          [class.bg-emerald-950/95]="toast.tipo === 'exito'"
          [class.border-emerald-500]="toast.tipo === 'exito'"
          [class.text-emerald-200]="toast.tipo === 'exito'"
          [class.shadow-[0_0_15px_rgba(16,185,129,0.35)]]="toast.tipo === 'exito'"

          [class.bg-red-950/95]="toast.tipo === 'error'"
          [class.border-retro-error]="toast.tipo === 'error'"
          [class.text-red-200]="toast.tipo === 'error'"
          [class.shadow-[0_0_15px_rgba(239,68,68,0.35)]]="toast.tipo === 'error'"

          [class.bg-retro-surfaceLight]="toast.tipo === 'info'"
          [class.border-retro-cyan]="toast.tipo === 'info'"
          [class.text-retro-cyan]="toast.tipo === 'info'"
          [class.shadow-neon-cyan]="toast.tipo === 'info'"
        >
          <div class="flex items-center gap-2">
            @if (toast.tipo === 'exito') {
              <span class="text-emerald-400 font-bold">[OK]</span>
            } @else if (toast.tipo === 'error') {
              <span class="text-retro-error font-bold">[ERROR]</span>
            } @else if (toast.tipo === 'info') {
              <span class="text-retro-cyan font-bold">[INFO]</span>
            } @else {
              <span class="text-retro-mustard font-bold">[AVISO]</span>
            }
            <span class="leading-relaxed">{{ toast.texto }}</span>
          </div>

          <button
            type="button"
            (click)="toastServicio.remover(toast.id)"
            class="text-zinc-400 hover:text-white font-bold ml-1 cursor-pointer"
            title="Cerrar notificación"
          >
            X
          </button>
        </div>
      }
    </div>
  `
})
export class ToastComponent {
  readonly toastServicio = inject(ToastService);
}
