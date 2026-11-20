import { Component, inject, signal, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { SupabaseService } from '../../services/supabase.service';
import { ToastService } from '../../services/toast.service';
import { NavbarComponent } from '../../components/navbar/navbar.component';
import { CuponDescuento } from '../../models/candy.model';

@Component({
  selector: 'app-promociones',
  imports: [RouterLink, NavbarComponent],
  templateUrl: './promociones.component.html'
})
export class PromocionesComponent implements OnInit {
  readonly authServicio = inject(AuthService);
  readonly supabaseServicio = inject(SupabaseService);
  readonly toastServicio = inject(ToastService);

  readonly cupones = signal<CuponDescuento[]>([]);
  readonly cargando = signal<boolean>(true);
  readonly codigoCopiado = signal<string | null>(null);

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

      if (!error && data) {
        this.cupones.set(data as CuponDescuento[]);
      } else {
        this.cupones.set([]);
      }
    } catch {
      this.cupones.set([]);
    } finally {
      this.cargando.set(false);
    }
  }

  async copiarCodigo(codigo: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(codigo);
      this.codigoCopiado.set(codigo);
      this.toastServicio.exito(`Cupón ${codigo} copiado al portapapeles.`);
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
      return 'Exclusivo para la primera compra realizada en la plataforma (uso único por socio).';
    }
    if (cupon.edad_minima && cupon.edad_minima > 0) {
      return `Exclusivo para espectadores de ${cupon.edad_minima} años o más.`;
    }
    if (cupon.limite_usos === 1) {
      return 'Válido una única vez por socio en entradas y combos del Candy Bar.';
    }
    return 'Válido para todo público en entradas y combos del Candy Bar.';
  }
}
