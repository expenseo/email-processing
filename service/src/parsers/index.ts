import { bbva } from "./bbva";
import type { BankParser } from "./types";

/** To support another bank, add its parser here. */
export const parsers: BankParser[] = [bbva];
