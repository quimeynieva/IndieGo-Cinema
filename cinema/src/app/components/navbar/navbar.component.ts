import { Component, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { CandyCarritoService } from '../../services/candy-carrito.service';

export type SeccionNavbar =
  | 'cartelera'
  | 'catalogo'
  | 'candy'
  | 'promociones'
  | 'perfil'
  | 'mis-entradas'
  | 'admin'
  | 'otra';

@Component({
  selector: 'app-navbar',
  imports: [RouterLink],
  templateUrl: './navbar.component.html'
})
export class NavbarComponent {
  readonly authServicio = inject(AuthService);
  readonly carritoServicio = inject(CandyCarritoService);
  private readonly router = inject(Router);

  readonly seccionActiva = input<SeccionNavbar>('otra');
  readonly rutaVolver = input<string | null>(null);
  readonly textoVolver = input<string>('Inicio');
  readonly tituloSeccion = input<string | null>(null);
  readonly badgeSeccion = input<string | null>(null);
  readonly ocultarEnImpresion = input<boolean>(false);
  readonly mostrarTicket = input<boolean>(true);
  readonly mostrarBordeCinta = input<boolean>(true);

  readonly menuMovilAbierto = signal<boolean>(false);

  readonly enlacesPrincipales: readonly { id: SeccionNavbar; label: string; ruta: string }[] = [
    { id: 'cartelera', label: 'Cartelera', ruta: '/' },
    { id: 'catalogo', label: 'Catálogo VHS', ruta: '/catalogo' },
    { id: 'candy', label: 'Candy Bar', ruta: '/checkout/candy' },
    { id: 'promociones', label: 'Promociones', ruta: '/promociones' }
  ];

  alternarMenuMovil(): void {
    this.menuMovilAbierto.update((v) => !v);
  }

  cerrarMenuMovil(): void {
    this.menuMovilAbierto.set(false);
  }

  async logout(): Promise<void> {
    this.menuMovilAbierto.set(false);
    await this.authServicio.cerrarSesion();
    await this.router.navigate(['/']);
  }
}
