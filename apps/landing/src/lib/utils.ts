import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge Tailwind classes. Used by shadcn and Skiper UI components. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
