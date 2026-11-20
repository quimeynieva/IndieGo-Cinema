import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { SupabaseService } from '../services/supabase.service';
import { ToastService } from '../services/toast.service';
import { RolUsuario } from '../models/usuario.model';

export const roleGuard: CanActivateFn = async (route, state) => {
  const authServicio = inject(AuthService);
  const supabaseServicio = inject(SupabaseService);
  const router = inject(Router);
  const toastServicio = inject(ToastService);

  const rolesPermitidos = (route.data?.['rolesPermitidos'] as RolUsuario[]) || ['admin'];
  const permitirRolPersonalizadoAdmin = Boolean(route.data?.['permitirRolPersonalizadoAdmin']);

  let usuario = authServicio.usuario();
  if (!usuario) {
    const { data: { session } } = await supabaseServicio.cliente.auth.getSession();
    if (session?.user) {
      authServicio.usuario.set(session.user);
      usuario = session.user;
    }
  }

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

  if (permitirRolPersonalizadoAdmin && authServicio.tieneAlgunPermisoAdmin()) {
    return true;
  }

  toastServicio.error(
    `Acceso restringido: Tu cuenta no tiene permisos habilitados para esta sección.`
  );

  return router.createUrlTree(['/']);
};
