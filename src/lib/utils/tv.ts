import { createTV } from 'tailwind-variants';
import { twMergeConfig } from './twMergeConfig';

/** tailwind-variants の tv。テーマの段を知っている tailwind-merge で重なりを消す */
export const tv = createTV({ twMergeConfig });
export type { VariantProps } from 'tailwind-variants';
