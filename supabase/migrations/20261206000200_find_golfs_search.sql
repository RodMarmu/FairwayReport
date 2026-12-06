-- Recherche des golfs plus tolérante (saisie au fil de l'eau) : sans accents ni majuscules,
-- chaque mot tapé doit apparaître dans le nom ou la ville (ex. « vallee tou » → Golf de la Vallée Verte, Toulouse).
create or replace function public.fold(t text) returns text language sql immutable set search_path = '' as $$
  select lower(translate(coalesce(t, ''), 'ÀÂÄÁÃÉÈÊËÍÎÏÌÓÔÖÒÕÚÙÛÜÇÑàâäáãéèêëíîïìóôöòõúùûüçñ''’-', 'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn   '))
$$;
grant execute on function public.fold(text) to anon, authenticated;

create or replace function public.find_golfs(p_lat double precision default null, p_lng double precision default null,
                                             p_query text default null, p_limit int default 10)
returns table (id uuid, slug text, name text, city text, distance_km double precision)
language sql stable security definer set search_path = '' as $$
  with q as (
    select coalesce(array_remove(regexp_split_to_array(trim(public.fold(p_query)), '\s+'), ''), '{}') as words
  )
  select g.id, g.slug, g.name, g.city,
         case when p_lat is null or p_lng is null or g.lat is null or g.lng is null then null
              else 2 * 6371 * asin(sqrt(
                     power(sin(radians(g.lat - p_lat) / 2), 2)
                     + cos(radians(p_lat)) * cos(radians(g.lat)) * power(sin(radians(g.lng - p_lng) / 2), 2)))
         end as d
  from public.tenants g, q
  where not exists (
    select 1 from unnest(q.words) w
    where position(w in public.fold(g.name || ' ' || g.city || ' ' || g.slug)) = 0
  )
  order by d nulls last, g.name
  limit least(greatest(coalesce(p_limit, 10), 1), 50)
$$;
grant execute on function public.find_golfs(double precision, double precision, text, int) to anon, authenticated;
