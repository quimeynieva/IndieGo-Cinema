import { Component, inject, signal, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { SupabaseService } from '../../services/supabase.service';
import { ToastService } from '../../services/toast.service';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { CuponDescuento } from '../../models/candy.model';

@Component({
  selector: 'app-promociones',
  imports: [RouterLink],
  templateUrl: './promociones.component.html'
})
export class PromocionesComponent implements OnInit {
  readonly authServicio = inject(AuthService);
  readonly supabaseServicio = inject(SupabaseService);
  readonly toastServicio = inject(ToastService);
  readonly carritoServicio = inject(CandyCarritoService);

  readonly cupones = signal<CuponDescuento[]>([]);
  readonly cargando = signal<boolean>(true);
  readonly codigoCopiado = signal<string | null>(null);

  private readonly cuponesReserva: CuponDescuento[] = [
    {
      id: 'cup-1',
      codigo: 'BIENVENIDA20',
      porcentaje: 20,
      edad_minima: 0,
      is_first_purchase: true,
      activo: true
    },
    {
      id: 'cup-2',
      codigo: 'SENIOR50',
      porcentaje: 30,
      edad_minima: 50,
      is_first_purchase: false,
      activo: true
    },
    {
      id: 'cup-3',
      codigo: 'INDIE10',
      porcentaje: 10,
      edad_minima: 0,
      is_first_purchase: false,
      activo: true
    }
  ];

  async ngOnInit(): Promise<void> {
    await this.cargarCupones();
  }

  async cargarCupones(): Promise<void> {
    this.cargando.set(true);
    try {
      const { data, error } = await this.supabaseServicio.cliente
        .from('coupons')
        .select('*')
        .eq('activo', true)
        .order('porcentaje', { ascending: false });

      if (!error && data && data.length > 0) {
        this.cupones.set(data as CuponDescuento[]);
      } else if (error) {
        this.cupones.set(this.cuponesReserva);
      } else {
        this.cupones.set([]);
      }
    } catch {
      this.cupones.set(this.cuponesReserva);
    } finally {
      this.cargando.set(false);
    }
  }

  async copiarCodigo(codigo: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(codigo);
      this.codigoCopiado.set(codigo);
      this.toastServicio.exito(`[OK] Cupón ${codigo} copiado al portapapeles.`);
      setTimeout(() => {
        if (this.codigoCopiado() === codigo) {
          this.codigoCopiado.set(null);
        }
      }, 3000);
    } catch {
      this.toastServicio.info(`Código: ${codigo}`);
    }
  }

  obtenerRestriccion(cupon: CuponDescuento): string {
    if (cupon.is_first_purchase) {
      return 'Exclusivo para la primera compra realizada en la plataforma.';
    }
    if (cupon.edad_minima && cupon.edad_minima > 0) {
      return `Exclusivo para espectadores de ${cupon.edad_minima} años o más.`;
    }
    return 'Válido para todo público en entradas y combos del Candy Bar.';
  }

  readonly menuMovilAbierto = signal<boolean>(false);

  alternarMenuMovil(): void {
    this.menuMovilAbierto.update((v) => !v);
  }

  cerrarMenuMovil(): void {
    this.menuMovilAbierto.set(false);
  }

  async logout(): Promise<void> {
    this.menuMovilAbierto.set(false);
    await this.authServicio.cerrarSesion();
  }
}

