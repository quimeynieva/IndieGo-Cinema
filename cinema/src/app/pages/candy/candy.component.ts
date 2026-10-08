import { Component, inject, signal, computed } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CurrencyPipe } from '@angular/common';
import { CandyCarritoService } from '../../services/candy-carrito.service';
import { ToastService } from '../../services/toast.service';
import { AuthService } from '../../services/auth.service';
import { SupabaseService } from '../../services/supabase.service';
import { ProductoCandy, CategoriaCandy } from '../../models/candy.model';

@Component({
  selector: 'app-candy',
  imports: [RouterLink, CurrencyPipe],
  templateUrl: './candy.component.html'
})
export class CandyComponent {
  readonly carritoServicio = inject(CandyCarritoService);
  private readonly router = inject(Router);
  readonly toastServicio = inject(ToastService);
  readonly authServicio = inject(AuthService);

  readonly supabaseServicio = inject(SupabaseService);

  readonly categoriaActiva = signal<string>('Todas');

  readonly listaCategorias: readonly string[] = [
    'Todas',
    'Combos',
    'Pochoclos',
    'Bebidas',
    'Golosinas'
  ];

  readonly productosFiltrados = computed<ProductoCandy[]>(() => {
    const cat = this.categoriaActiva();
    const todos = this.carritoServicio.productosCandy();
    if (cat === 'Todas') return todos;
    return todos.filter((p) => p.categoria === cat);
  });

  readonly cantidadItemsCandy = computed<number>(() => {
    return this.carritoServicio.itemsCandy().reduce((acc, i) => acc + i.cantidad, 0);
  });

  seleccionarCategoria(cat: string): void {
    this.categoriaActiva.set(cat);
  }

  agregarProducto(producto: ProductoCandy): void {
    this.carritoServicio.agregarProductoCandy(producto);
  }

  async canjearConPuntos(producto: ProductoCandy): Promise<void> {
    const perfil = this.authServicio.perfil();
    if (!perfil) {
      this.toastServicio.info('Inicia sesión para canjear tus puntos del club.');
      return;
    }

    const costo = producto.puntos_costo || 0;
    if (costo <= 0) {
      this.toastServicio.error('Este producto no admite canje por puntos.');
      return;
    }

    if ((perfil.puntos_fidelidad || 0) < costo) {
      this.toastServicio.error(
        `Puntos insuficientes. Tienes ${perfil.puntos_fidelidad || 0} pts y necesitas ${costo} pts.`
      );
      return;
    }

    const nuevosPuntos = (perfil.puntos_fidelidad || 0) - costo;
    await this.supabaseServicio.cliente
      .from('users_profiles')
      .update({ puntos_fidelidad: nuevosPuntos })
      .eq('id', perfil.id);

    this.authServicio.perfil.update((p) => (p ? { ...p, puntos_fidelidad: nuevosPuntos } : null));

    const canje = {
      id: `cnj-${Date.now()}`,
      user_id: perfil.id,
      producto_nombre: producto.nombre,
      puntos_gastados: costo,
      fecha: new Date().toISOString(),
      codigo_retiro: `CNJ-${Math.random().toString(36).substring(2, 7).toUpperCase()}`
    };
    this.authServicio.registrarCanje(canje);

    this.carritoServicio.agregarProductoCanjeado(producto);
    this.toastServicio.exito(`[OK] ¡Premio canjeado! "${producto.nombre}" agregado sin costo (${costo} pts).`);
  }

  disminuirProducto(productoId: string): void {
    this.carritoServicio.disminuirProductoCandy(productoId);
  }

  obtenerCantidad(productoId: string): number {
    return this.carritoServicio.obtenerCantidadProducto(productoId);
  }

  irAlPago(): void {
    void this.router.navigate(['/checkout/pago']);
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
