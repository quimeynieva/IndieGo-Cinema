import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { SupabaseService } from '../services/supabase.service';

export const authGuard: CanActivateFn = async (route, state) => {
  const authServicio = inject(AuthService);
  const router = inject(Router);
  const supabaseServicio = inject(SupabaseService);

  if (authServicio.estaAutenticado()) {
    return true;
  }

  const { data: { session } } = await supabaseServicio.cliente.auth.getSession();
  if (session?.user) {
    authServicio.usuario.set(session.user);
    await authServicio.cargarPerfil(session.user.id);
    return true;
  }

  return router.createUrlTree(['/login'], {
    queryParams: { redirigir: state.url }
  });
};
