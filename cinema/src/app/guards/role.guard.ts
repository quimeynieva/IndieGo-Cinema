import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { RolUsuario } from '../models/usuario.model';

export const roleGuard: CanActivateFn = async (route, state) => {
  const authServicio = inject(AuthService);
  const router = inject(Router);
  const toastServicio = inject(ToastService);

  const rolesPermitidos = (route.data?.['rolesPermitidos'] as RolUsuario[]) || ['admin'];

  const usuario = authServicio.usuario();
  if (!usuario) {
    toastServicio.error('Debes iniciar sesión para acceder a este panel de control.');
    return router.createUrlTree(['/login'], {
      queryParams: { redirigir: state.url }
    });
  }

  let perfil = authServicio.perfil();
  if (!perfil) {
    perfil = await authServicio.cargarPerfil(usuario.id);
  }

  const rolActual = perfil?.rol ?? 'cliente';

  if (rolActual === 'admin') {
    return true;
  }

  if (rolesPermitidos.includes(rolActual)) {
    return true;
  }

  toastServicio.error(
    `Acceso restringido: Tu rol actual (${rolActual.toUpperCase()}) no tiene permisos para esta sección.`
  );

  return router.createUrlTree(['/']);
};
