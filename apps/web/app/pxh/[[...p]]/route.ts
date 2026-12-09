import { handle } from '@/lib/px';

// Semua request ke domain proxy diarahkan ke sini oleh rewrite di next.config.ts. Di domain utama selalu 404.
export const dynamic = 'force-dynamic';
export const maxDuration = 30;
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE, handle as HEAD, handle as OPTIONS };
