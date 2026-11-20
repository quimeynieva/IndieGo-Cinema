import { Injectable, signal, WritableSignal } from '@angular/core';
import { formatearErrorAmigable } from '../utils/errores';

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

  error(error: unknown, duracionMs: number = 4000, fallback?: string): void {
    const mensajeLimpio = formatearErrorAmigable(error, fallback);
    this.mostrar(mensajeLimpio, 'error', duracionMs);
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
