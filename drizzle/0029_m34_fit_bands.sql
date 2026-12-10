-- M34: the bands got smaller (1-3, 4-7, 8-10). Move each subscription to the band of its plan that fits its
-- active staff today (the largest band when none is big enough), so nobody starts over their limit.
UPDATE public.subscriptions s SET band_id = fit.band_id
FROM (
  SELECT DISTINCT ON (s2.business_id) s2.business_id, b.id AS band_id
  FROM public.subscriptions s2
  JOIN public.plan_bands b ON b.plan_id = s2.plan_id AND b.is_active
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS n FROM public.memberships m WHERE m.business_id = s2.business_id AND m.is_active
  ) staff
  ORDER BY s2.business_id, (staff.n BETWEEN b.min_staff AND b.max_staff) DESC, b.max_staff DESC
) fit
WHERE s.business_id = fit.business_id AND s.band_id <> fit.band_id;
