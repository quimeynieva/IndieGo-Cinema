import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { NavbarComponent } from '../../components/navbar/navbar.component';
import { CuponDescuento } from '../../models/candy.model';
import { CODIGO_CUPON_REGEX, calcularEdad } from '../../utils/validadores';

@Component({
  selector: 'app-checkout',
  imports: [RouterLink, ReactiveFormsModule, CurrencyPipe, DatePipe, NavbarComponent],
  templateUrl: './checkout.component.html'
})
export class CheckoutComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  readonly carritoServicio = inject(CandyCarritoService);
  readonly authServicio = inject(AuthService);
  private readonly router = inject(Router);
  readonly toastServicio = inject(ToastService);

  readonly procesandoPago = signal<boolean>(false);
  readonly mensajeCupon = signal<{ texto: string; error: boolean } | null>(null);
  readonly cuponesVigentes = signal<CuponDescuento[]>([]);

  readonly formularioCupon = this.fb.nonNullable.group({
    codigo: [
      '',
      [
        Validators.required,
        Validators.minLength(3),
        Validators.maxLength(25),
        Validators.pattern(CODIGO_CUPON_REGEX)
      ]
    ]
  });

  readonly perfil = this.authServicio.perfil;
  readonly estaAutenticado = this.authServicio.estaAutenticado;

  readonly esSoloCandy = computed<boolean>(() => {
    return this.carritoServicio.butacasSeleccionadas().length === 0 && this.carritoServicio.itemsCandy().length > 0;
  });

  readonly carritoVacio = computed<boolean>(() => {
    return this.carritoServicio.butacasSeleccionadas().length === 0 && this.carritoServicio.itemsCandy().length === 0;
  });

  readonly restriccionPelicula = computed<number>(() => {
    if (this.esSoloCandy()) return 0;
    return this.carritoServicio.pelicula()?.restriccion_edad ?? 0;
  });

  readonly edadUsuario = computed<number | null>(() => {
    return calcularEdad(this.perfil()?.fecha_nacimiento);
  });

  readonly esMenorParaPelicula = computed<boolean>(() => {
    const rest = this.restriccionPelicula();
    const edad = this.edadUsuario();
    return rest > 0 && edad !== null && edad < rest;
  });

  readonly descuentoSaldo = computed<number>(() => {
    return this.carritoServicio.calcularDescuentoSaldo(this.perfil()?.saldo_credito ?? 0);
  });

  readonly totalPagar = computed<number>(() => {
    return Math.max(0, this.carritoServicio.baseConCupon() - this.descuentoSaldo());
  });

  readonly puntosGanados = computed<number>(() => {
    return Math.floor(this.totalPagar());
  });

  async ngOnInit(): Promise<void> {
    const [purgadas, cupones] = await Promise.all([
      this.carritoServicio.sincronizarButacasDisponibles(false),
      this.carritoServicio.obtenerCuponesActivos()
    ]);

    this.cuponesVigentes.set(cupones);

    if (purgadas > 0) {
      if (this.carritoServicio.ultimoMotivoPurga() === 'cancelada') {
        this.toastServicio.error(
          'La función que tenías en tu carrito fue cancelada o eliminada. Se quitaron esas entradas automáticamente.',
          5500
        );
      } else {
        this.toastServicio.info(
          `Se quitaron ${purgadas} butaca(s) del carrito porque ya figuraban compradas u ocupadas.`
        );
      }
    }
  }

  cuponInvalido(): boolean {
    const control = this.formularioCupon.controls.codigo;
    return control.invalid && control.touched;
  }

  obtenerErrorCupon(): string {
    const errors = this.formularioCupon.controls.codigo.errors;
    if (!errors) return '';
    if (errors['required']) return 'Ingresa un código promocional.';
    if (errors['minlength']) return 'El código debe tener al menos 3 caracteres.';
    if (errors['maxlength']) return 'El código no puede superar los 25 caracteres.';
    if (errors['pattern']) return 'Solo se permiten letras, números y guiones (sin espacios).';
    return 'Código inválido.';
  }

  async aplicarCupon(): Promise<void> {
    const limpio = this.formularioCupon.controls.codigo.value.trim().toUpperCase();
    this.formularioCupon.controls.codigo.setValue(limpio);

    if (this.formularioCupon.invalid) {
      this.formularioCupon.markAllAsTouched();
      return;
    }

    const res = await this.carritoServicio.validarYAplicarCupon(limpio, this.perfil());

    this.mensajeCupon.set({ texto: res.mensaje, error: !res.exito });

    if (res.exito) {
      this.toastServicio.exito(res.mensaje);
    } else {
      this.toastServicio.error(res.mensaje);
    }
  }

  quitarCupon(): void {
    this.carritoServicio.removerCupon();
    this.formularioCupon.reset({ codigo: '' });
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

  toggleSaldo(): void {
    this.carritoServicio.usarSaldoCredito.update((v) => !v);
  }

  async confirmarPago(): Promise<void> {
    if (this.carritoVacio()) {
      this.toastServicio.error('El carrito está vacío. Agrega entradas o productos del Candy Bar.');
      return;
    }

    const purgadas = await this.carritoServicio.sincronizarButacasDisponibles(false);
    if (purgadas > 0) {
      if (this.carritoServicio.ultimoMotivoPurga() === 'cancelada') {
        this.toastServicio.error(
          'La función seleccionada fue cancelada o eliminada. No se realizó ningún cobro.'
        );
        return;
      }
      if (this.carritoVacio()) {
        this.toastServicio.error('Las butacas de tu carrito ya fueron compradas anteriormente.');
        return;
      }
    }

    this.procesandoPago.set(true);

    const res = await this.carritoServicio.procesarPago(this.perfil());
    this.procesandoPago.set(false);

    if (res.exito) {
      const usuario = this.authServicio.usuario();
      if (usuario) {
        void this.authServicio.cargarPerfil(usuario.id);
      }
      this.toastServicio.exito('Pago aprobado. Se generó tu comprobante con código QR único.');
      await this.router.navigate(['/checkout/exito']);
    } else {
      console.error('[ConfirmarCompra]', res.error);
      this.toastServicio.error(res.error || 'Ocurrió un error al procesar el pago.');
    }
  }
}
