import { Routes } from '@angular/router';
import { roleGuard } from './guards/role.guard';
import { authGuard } from './guards/auth.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/landing/landing.component').then((m) => m.LandingComponent),
  },
  {
    path: 'catalogo',
    loadComponent: () =>
      import('./pages/catalogo/catalogo.component').then((m) => m.CatalogoComponent),
  },
  {
    path: 'pelicula/:id',
    loadComponent: () =>
      import('./pages/detalle-pelicula/detalle-pelicula.component').then(
        (m) => m.DetallePeliculaComponent
      ),
  },
  {
    path: 'funcion/:funcionId/butacas',
    loadComponent: () =>
      import('./pages/seleccion-butacas/seleccion-butacas.component').then(
        (m) => m.SeleccionButacasComponent
      ),
  },
  {
    path: 'checkout/candy',
    loadComponent: () =>
      import('./pages/candy/candy.component').then((m) => m.CandyComponent),
  },
  {
    path: 'candy-bar',
    redirectTo: 'checkout/candy',
    pathMatch: 'full',
  },
  {
    path: 'checkout/pago',
    loadComponent: () =>
      import('./pages/checkout/checkout.component').then((m) => m.CheckoutComponent),
  },
  {
    path: 'checkout/exito',
    loadComponent: () =>
      import('./pages/ticket-success/ticket-success.component').then(
        (m) => m.TicketSuccessComponent
      ),
  },
  {
    path: 'mis-entradas',
    loadComponent: () =>
      import('./pages/mis-entradas/mis-entradas.component').then(
        (m) => m.MisEntradasComponent
      ),
    canActivate: [authGuard],
  },
  {
    path: 'perfil',
    loadComponent: () =>
      import('./pages/perfil/perfil.component').then((m) => m.PerfilComponent),
    canActivate: [authGuard],
  },
  {
    path: 'mi-perfil',
    redirectTo: 'perfil',
    pathMatch: 'full',
  },
  {
    path: 'promociones',
    loadComponent: () =>
      import('./pages/promociones/promociones.component').then(
        (m) => m.PromocionesComponent
      ),
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./pages/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'registro',
    loadComponent: () =>
      import('./pages/registro/registro.component').then((m) => m.RegistroComponent),
  },
  {
    path: 'empleado/validador',
    loadComponent: () =>
      import('./pages/empleado/validador-qr.component').then((m) => m.ValidadorQrComponent),
    canActivate: [roleGuard],
    data: { rolesPermitidos: ['empleado', 'admin'] },
  },
  {
    path: 'empleado',
    redirectTo: 'empleado/validador',
    pathMatch: 'full',
  },
  {
    path: 'admin/dashboard',
    loadComponent: () =>
      import('./pages/admin/admin-dashboard.component').then((m) => m.AdminDashboardComponent),
    canActivate: [roleGuard],
    data: { rolesPermitidos: ['admin'], permitirRolPersonalizadoAdmin: true },
  },
  {
    path: 'admin',
    redirectTo: 'admin/dashboard',
    pathMatch: 'full',
  },
  {
    path: '**',
    redirectTo: '',
  },
];
