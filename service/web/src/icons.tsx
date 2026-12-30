import type { Category, GoalIcon, Transaction } from "../../shared/types";

const PATHS = {
  cart: "M3 4h2.200l2.3 11h10.300l2-8H6M9 19.500h.01M16.5 19.500h.01",
  fork: "M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7c-2.3 0-3-2-3-5 0-3.5 1.3-6 3-6z",
  car: "M4.5 16.500V12L6.5 6.500h11l2 5.500v4.500zM4.5 12h15M7 16.500V19M17 16.500V19",
  ask: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.500a2.5 2.5 0 1 1 3.5 2.300c-.7.3-1 .8-1 1.700M12 16.500h.01",
  heart: "M12 20S4 15 4 9.200A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.200C20 15 12 20 12 20zM12 10v5M9.5 12.500h5",
  house: "M3 10.5 12 3l9 7.500V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  dots: "M5.6 12a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0M11.4 12a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0M17.2 12a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0",
  calendar: "M5 5h14a1.5 1.5 0 0 1 1.5 1.500v12A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.500v-12A1.5 1.5 0 0 1 5 5zM8 3v4M16 3v4M3.5 10h17",
  shield: "M12 3l7.5 2.500V11c0 5-3.2 8.5-7.5 10-4.3-1.5-7.5-5-7.5-10V5.500z",
  laptop: "M5 5h14v10.500H5zM2.5 19h19",
  flag: "M5 21V4.500c4.5-2.5 8 2.5 14 0v9c-6 2.5-9.5-2.5-14 0",
  receipt: "M5 3v18l2.3-1.500L9.7 21 12 19.500l2.3 1.5 2.4-1.500L19 21V3l-2.3 1.500L14.3 3 12 4.5 9.7 3 7.3 4.500zM9 9.500h6M9 13.500h6",
  pie: "M11 4a8.5 8.5 0 1 0 9 9h-9zM15 3.300A8.5 8.5 0 0 1 20.7 9H15z",
  bell: "M6 9.500a6 6 0 0 1 12 0c0 5 2 6.5 2 6.500H4s2-1.5 2-6.500zM10 19.500a2.2 2.2 0 0 0 4 0",
  plus: "M12 5v14M5 12h14",
  down: "M6 9.500l6 6 6-6",
  right: "M9.5 5l7 7-7 7",
  back: "M14.5 5l-7 7 7 7",
  check: "M5 12.500l4.5 4.500L19 7.5",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.5 4.5",
  close: "M6 6l12 12M18 6L6 18",
  warning: "M12 4 2.8 20h18.400zM12 10v4.500M12 17.200h.01",
  mail: "M4.5 5.500h15A1.5 1.5 0 0 1 21 7v10a1.5 1.5 0 0 1-1.5 1.500h-15A1.5 1.5 0 0 1 3 17V7a1.5 1.5 0 0 1 1.5-1.500zM3.5 7l8.5 6 8.5-6",
  card: "M4.5 5.500h15A1.5 1.5 0 0 1 21 7v10a1.5 1.5 0 0 1-1.5 1.500h-15A1.5 1.5 0 0 1 3 17V7a1.5 1.5 0 0 1 1.5-1.500zM3 10h18M7 14.500h3",
  cash: "M3.5 7h17v10h-17zM12 14.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  incoming: "M12 4v12M6.5 11l5.5 5.500L17.5 11M5 20h14",
} as const;
export type IconName = keyof typeof PATHS;

export const CATEGORY_ICON: Record<Category, IconName> = {
  Mercado: "cart", Hogar: "house", Restaurantes: "fork", Transporte: "car", Salud: "heart", Otros: "dots",
};
export const GOAL_ICON_NAMES: Record<GoalIcon, string> = {
  flag: "Meta", shield: "Emergencia", laptop: "Tecnología", house: "Hogar", car: "Vehículo", heart: "Salud",
};

export const transactionIcon = (row: Transaction): IconName =>
  row.kind === "income" || row.kind === "refund" ? "incoming"
    : row.kind === "withdrawal" ? "cash"
      : row.category ? CATEGORY_ICON[row.category] : row.counts ? "ask" : "receipt";

export function Icon({ name, size = 21, style }: { name: IconName; size?: number; style?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style={style}>
      <path d={PATHS[name]} />
    </svg>
  );
}
