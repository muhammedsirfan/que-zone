import type { MetadataRoute } from 'next';
import { STRINGS } from '@/shared/strings/en';

export default function manifest(): MetadataRoute.Manifest {
  const icon = (file: string, size: number, purpose?: 'maskable') => ({
    src: `/icons/${file}.png`,
    sizes: `${size}x${size}`,
    type: 'image/png',
    purpose,
  });
  return {
    name: STRINGS.app.name,
    short_name: STRINGS.app.name,
    description: STRINGS.app.description,
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#f4f6f5',
    theme_color: '#0a7d5a',
    icons: [icon('icon-192', 192), icon('icon-512', 512), icon('icon-maskable-512', 512, 'maskable')],
  };
}
