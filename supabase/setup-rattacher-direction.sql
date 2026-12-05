-- À lancer APRÈS t'être connecté une première fois à l'espace Direction de l'appli
-- (le compte est créé à la connexion). Remplace l'e-mail par le tien.
insert into public.tenant_members (tenant_id, user_id, role)
select t.id, u.id, 'direction'
from public.tenants t, auth.users u
where t.slug = 'vallee-verte' and u.email = 'ton-email@exemple.fr'
on conflict do nothing;
