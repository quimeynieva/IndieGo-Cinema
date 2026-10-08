import { Injectable, signal, WritableSignal } from '@angular/core';

export type TipoToast = 'exito' | 'error' | 'info' | 'retro';

export interface MensajeToast {
  id: string;
  texto: string;
  tipo: TipoToast;
}

@Injectable({
  providedIn: 'root'
})
export class ToastService {
  readonly toasts: WritableSignal<MensajeToast[]> = signal<MensajeToast[]>([]);

  mostrar(texto: string, tipo: TipoToast = 'retro', duracionMs: number = 3500): void {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const nuevoToast: MensajeToast = { id, texto, tipo };

    this.toasts.update((actuales) => [...actuales, nuevoToast]);

    setTimeout(() => {
      this.remover(id);
    }, duracionMs);
  }

  exito(texto: string, duracionMs: number = 3500): void {
    this.mostrar(texto, 'exito', duracionMs);
  }

  error(texto: string, duracionMs: number = 4000): void {
    this.mostrar(texto, 'error', duracionMs);
  }

  info(texto: string, duracionMs: number = 3500): void {
    this.mostrar(texto, 'info', duracionMs);
  }

  retro(texto: string, duracionMs: number = 3500): void {
    this.mostrar(texto, 'retro', duracionMs);
  }

  remover(id: string): void {
    this.toasts.update((actuales) => actuales.filter((t) => t.id !== id));
  }
}
