import type { PointId } from '@guti-arena/engine';
import { useT } from '@/i18n';
import { useNum } from './use-num.ts';

const COLS = 'abcdefghi';

/** A point's full name for screen readers ("Row 3, column 4") and its short tag for the move list ("d3"). */
export function usePlace(): { full: (id: PointId) => string; short: (id: PointId) => string } {
  const t = useT('game');
  const num = useNum();
  return {
    full(id) {
      const [kind, a, b, c] = id.split('-');
      return kind === 'g'
        ? t('point.grid', { row: num(Number(a) + 1), col: num(Number(b) + 1) })
        : t('point.triangle', { side: t(`side.${a}`), row: t(`row.${b}`), n: num(Number(c) + 1) });
    },
    short(id) {
      const [kind, a, b, c] = id.split('-');
      return kind === 'g'
        ? `${COLS[Number(b)] ?? '?'}${num(Number(a) + 1)}`
        : `${t(`side.${a}`).slice(0, 1)}${b === 'm' ? '' : '′'}${num(Number(c) + 1)}`;
    },
  };
}
