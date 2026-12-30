import { TimeZoneCode } from '@/types/academic';
import { ZONE_METADATA } from '@/lib/time-utils';

export function ZoneBadge({
  zone,
  showRange = false,
}: {
  zone: TimeZoneCode;
  showRange?: boolean;
}) {
  const meta = ZONE_METADATA[zone];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${meta.badgeClass}`}
      title={meta.rangeLabel}
    >
      <span>Zone {meta.code}</span>
      {showRange && <span className="opacity-75">({meta.rangeLabel})</span>}
    </span>
  );
}
