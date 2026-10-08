import { Component, inject, signal, computed } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-checkout',
  imports: [RouterLink, FormsModule, CurrencyPipe, DatePipe],
  templateUrl: './checkout.component.html'
})
export class CheckoutComponent {
  readonly carritoServicio = inject(CandyCarritoService);
  readonly authServicio = inject(AuthService);
  private readonly router = inject(Router);
  readonly toastServicio = inject(ToastService);

  readonly codigoCupon = signal<string>('');
  readonly procesandoPago = signal<boolean>(false);
  readonly mensajeCupon = signal<{ texto: string; error: boolean } | null>(null);

  readonly perfil = this.authServicio.perfil;
  readonly estaAutenticado = this.authServicio.estaAutenticado;

  readonly descuentoSaldo = computed<number>(() => {
    return this.carritoServicio.calcularDescuentoSaldo(this.perfil()?.saldo_credito ?? 0);
  });

  readonly totalPagar = computed<number>(() => {
    return Math.max(
      0,
      this.carritoServicio.baseConCupon() - this.descuentoSaldo()
    );
  });

  readonly puntosGanados = computed<number>(() => {
    return Math.floor(this.totalPagar());
  });

  async aplicarCupon(): Promise<void> {
    const res = await this.carritoServicio.validarYAplicarCupon(
      this.codigoCupon(),
      this.perfil()
    );

    this.mensajeCupon.set({ texto: res.mensaje, error: !res.exito });

    if (res.exito) {
      this.toastServicio.exito(res.mensaje);
    } else {
      this.toastServicio.error(res.mensaje);
    }
  }

  quitarCupon(): void {
    this.carritoServicio.removerCupon();
    this.codigoCupon.set('');
    this.mensajeCupon.set(null);
    this.toastServicio.info('Cupón de descuento removido.');
  }

  quitarButaca(index: number): void {
    const butacas = this.carritoServicio.butacasSeleccionadas();
    if (index >= 0 && index < butacas.length) {
      const b = butacas[index];
      this.carritoServicio.eliminarButacaPorIndice(index);
      this.toastServicio.info(`Butaca Fila ${b.fila} - Asiento ${b.columna} eliminada.`);
    }
  }

  quitarCandy(productoId: string): void {
    const item = this.carritoServicio.itemsCandy().find((i) => i.producto.id === productoId);
    this.carritoServicio.eliminarProductoCandy(productoId);
    if (item) {
      this.toastServicio.info(`${item.producto.nombre} eliminado del pedido.`);
    }
  }

  readonly esSoloCandy = computed<boolean>(() => {
    return this.carritoServicio.butacasSeleccionadas().length === 0 && this.carritoServicio.itemsCandy().length > 0;
  });

  readonly carritoVacio = computed<boolean>(() => {
    return this.carritoServicio.butacasSeleccionadas().length === 0 && this.carritoServicio.itemsCandy().length === 0;
  });

  toggleSaldo(): void {
    this.carritoServicio.usarSaldoCredito.update((v) => !v);
  }

  async confirmarPago(): Promise<void> {
    if (this.carritoVacio()) {
      this.toastServicio.error('El carrito está vacío. Agrega entradas o productos del Candy Bar.');
      return;
    }

    this.procesandoPago.set(true);

    const res = await this.carritoServicio.procesarPago(this.perfil());
    this.procesandoPago.set(false);

    if (res.exito) {
      this.toastServicio.exito('¡Pago aprobado! Se generó tu pedido con código QR único.');
      await this.router.navigate(['/checkout/exito']);
    } else {
      this.toastServicio.error(res.error || 'Ocurrió un error al procesar el pago.');
    }
  }
}
