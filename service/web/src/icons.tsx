import type { Category, CategoryIcon, GoalIcon, Transaction } from "../../shared/types";

const PATHS = {
  cart: "M3 4h2.200l2.3 11h10.300l2-8H6M9 19.500h.01M16.5 19.500h.01",
  fork: "M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7c-2.3 0-3-2-3-5 0-3.5 1.3-6 3-6z",
  car: "M4.5 16.500V12L6.5 6.500h11l2 5.500v4.500zM4.5 12h15M7 16.500V19M17 16.500V19",
  ask: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.500a2.5 2.5 0 1 1 3.5 2.300c-.7.3-1 .8-1 1.700M12 16.500h.01",
  heart: "M12 20S4 15 4 9.200A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.200C20 15 12 20 12 20zM12 10v5M9.5 12.500h5",
  house: "M3 10.5 12 3l9 7.500V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  pencil: "M4 20l1-4.500L16.200 4.300a2 2 0 0 1 2.800 0l.7.7a2 2 0 0 1 0 2.800L8.500 19zM14 6.500l3.500 3.500",
  grip: "M5 9h14M5 15h14",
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
  bag: "M5.5 8h13l1 12.5h-15zM8.5 10.500V7a3.5 3.5 0 0 1 7 0v3.500",
  shirt: "M8.5 4 3 7l2 4.500 2.500-1V20h9v-9.500l2.500 1L21 7l-5.500-3a3.5 3.5 0 0 1-7 0z",
  gift: "M4 8.500h16V12H4zM5.5 12h13v8.500h-13zM12 8.500v12M12 8.500C9.500 8.500 7 7.800 7 5.700 7 4.400 8 3.500 9.200 3.500c2 0 2.800 2.500 2.800 5zM12 8.500c2.500 0 5-.7 5-2.800 0-1.300-1-2.200-2.200-2.200-2 0-2.800 2.500-2.800 5z",
  coffee: "M4.5 9h12v6.500a4.500 4.500 0 0 1-4.500 4.500H9a4.500 4.500 0 0 1-4.500-4.500zM16.500 10.500H18a2.500 2.500 0 0 1 0 5.500h-1.500M8.500 3v2.500M12.500 3v2.500",
  glass: "M4.5 4.500h15L12 13zM12 13v7.500M8 20.500h8M7.200 7.500h9.600",
  bulb: "M9 17.500c0-2.500-3-3.800-3-7.500a6 6 0 0 1 12 0c0 3.700-3 5-3 7.500zM9.500 20.500h5",
  wrench: "M20 7.500a5 5 0 0 1-6.700 5.200L7 19a2 2 0 0 1-2.900-2.900l6.300-6.300A5 5 0 0 1 16.500 4l-2.800 2.800.3 2.700 2.700.3z",
  phone: "M8 2.500h8A1.500 1.500 0 0 1 17.500 4v16a1.500 1.500 0 0 1-1.500 1.500H8A1.500 1.500 0 0 1 6.500 20V4A1.500 1.500 0 0 1 8 2.500zM11 18.500h2",
  bus: "M6.500 4h11A1.500 1.500 0 0 1 19 5.500V17H5V5.500A1.500 1.500 0 0 1 6.500 4zM5 11h14M7.500 17v2.500M16.500 17v2.500M8 14h.01M16 14h.01",
  fuel: "M5 20.500V5a1.500 1.500 0 0 1 1.500-1.500h6A1.500 1.500 0 0 1 14 5v15.500M3.500 20.500h12M5 10h9M14 13h1.500a1.500 1.500 0 0 1 1.500 1.500v2a1.700 1.700 0 0 0 3.500 0V9L17.500 6",
  plane: "M12 2.500c1 0 1.700 1.500 1.700 3.500v3.500l7.300 4.500v2l-7.300-2.200v4l2.300 1.700v1.500L12 20l-4 1v-1.500l2.300-1.700v-4L3 16v-2l7.300-4.500V6c0-2 .7-3.500 1.700-3.500z",
  pill: "M4.700 12.200l7.500-7.500a5 5 0 0 1 7.100 7.100l-7.500 7.500a5 5 0 0 1-7.100-7.100zM8.500 8.500l7 7",
  dumbbell: "M8 12h8M5.500 6.500H8v11H5.500zM16 6.500h2.500v11H16zM3 9.500v5M21 9.500v5",
  scissors: "M6 9a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6 20a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM8 8l12 10M8 16 20 6",
  smile: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.300 14c.8 1.500 2.100 2.300 3.700 2.300s2.900-.8 3.700-2.300M9 9.500h.01M15 9.500h.01",
  paw: "M12 11.500c-2.700 0-5.200 2.800-5.200 5.500 0 1.800 1.200 3 2.800 3 1 0 1.500-.4 2.400-.4s1.400.4 2.400.4c1.600 0 2.800-1.200 2.800-3 0-2.700-2.500-5.500-5.200-5.500zM4.500 12.800a1.500 2 0 1 0 0-4 1.500 2 0 0 0 0 4zM9.200 7.800a1.500 2 0 1 0 0-4 1.500 2 0 0 0 0 4zM14.800 7.800a1.500 2 0 1 0 0-4 1.500 2 0 0 0 0 4zM19.500 12.800a1.500 2 0 1 0 0-4 1.500 2 0 0 0 0 4z",
  leaf: "M5 19C4 10 9 4.500 20 4.500c0 10-5 15.500-13 13.500M5 20c1.500-5 4.500-8 9-10",
  book: "M12 6.500C10 5 7 4.500 3.500 4.500v14c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2v-14C17 4.500 14 5 12 6.500zM12 6.500v14",
  ticket: "M3.500 6.500h17V10a2 2 0 0 0 0 4v3.500h-17V14a2 2 0 0 0 0-4zM14.500 6.500v2M14.500 11v2M14.500 15.500v2",
  music: "M9 17.500V5l11-2v12.500M6.500 20A2.500 2.500 0 1 0 6.500 15a2.500 2.500 0 0 0 0 5zM17.500 18a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
  game: "M7.500 7h9a5 5 0 0 1 4.900 4l.6 4.200a2.500 2.500 0 0 1-4.500 1.800L16 15H8l-1.500 2A2.500 2.500 0 0 1 2 15.200L2.600 11a5 5 0 0 1 4.900-4zM8 9.500v3M6.500 11h3M15 11h.01M17.500 11h.01",
  person: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c.6-4 3.600-6 7.500-6s6.900 2 7.500 6",
  incoming: "M12 4v12M6.5 11l5.5 5.500L17.5 11M5 20h14",
} as const;
export type IconName = keyof typeof PATHS;

export const CATEGORY_ICON_NAMES: Record<CategoryIcon, string> = {
  cart: "Carrito", bag: "Bolsa", shirt: "Ropa", gift: "Regalo", fork: "Cubiertos", coffee: "Café", glass: "Copa", house: "Casa", bulb: "Bombillo",
  wrench: "Herramienta", phone: "Celular", laptop: "Computador", car: "Carro", bus: "Bus", fuel: "Gasolina", plane: "Avión", heart: "Corazón",
  pill: "Medicina", dumbbell: "Pesa", scissors: "Tijeras", smile: "Cara feliz", paw: "Mascota", leaf: "Hoja", book: "Libro", ticket: "Boleta",
  music: "Música", game: "Videojuegos", shield: "Escudo", receipt: "Recibo", dots: "Puntos",
};
export const GOAL_ICON_NAMES: Record<GoalIcon, string> = {
  flag: "Meta", shield: "Emergencia", laptop: "Tecnología", house: "Hogar", car: "Vehículo", heart: "Salud",
};

export const transactionIcon = (row: Transaction, categories: Category[]): IconName =>
  row.loan ? "person" : row.kind === "income" || row.kind === "refund" ? "incoming"
    : row.kind === "withdrawal" ? "cash"
      : row.category ? categories.find((category) => category.name === row.category)?.icon ?? "dots" : row.counts ? "ask" : "receipt";

export function Icon({ name, size = 21, style }: { name: IconName; size?: number; style?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style={style}>
      <path d={PATHS[name]} />
    </svg>
  );
}
