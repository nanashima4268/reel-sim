import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** shadcn's class-name helper: join, then let later Tailwind classes win */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
