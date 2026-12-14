import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ImageResponse } from 'next/og';
import { createElement } from 'react';

import { routing } from '@/i18n/routing';

export const alt = 'Mawid';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/**
 * Open Graph image per locale: the real app screens of that language next to the brand.
 * No text beyond the Latin brand name, so no Arabic font has to be embedded.
 */
export default async function OpengraphImage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  // Security: the locale selects a file, so only allow-listed values are used.
  const locale = routing.locales.find((candidate) => candidate === raw) ?? routing.defaultLocale;
  const read = async (name: string) => {
    const file = path.join(process.cwd(), 'public', 'landing', `${name}-${locale}.png`);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- `locale` is allow-listed above, `name` is a literal
    const bytes = await readFile(file);
    return `data:image/png;base64,${bytes.toString('base64')}`;
  };
  const [home, agent] = await Promise.all([read('m-home'), read('m-agent')]);

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 80px',
        background: 'linear-gradient(135deg, #0f766e 0%, #115e59 100%)',
        color: 'white',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {/* eslint-disable-next-line mawid/no-hardcoded-text -- the product name is not translated */}
        <div style={{ fontSize: 140, fontWeight: 700 }}>Mawid</div>
      </div>
      <div style={{ display: 'flex', gap: 32 }}>
        {[home, agent].map((src, index) =>
          // ImageResponse renders plain <img>; createElement keeps next/image's lint rule out of it.
          createElement('img', {
            key: index,
            src,
            width: 260,
            height: 526,
            alt: '',
            style: { borderRadius: 28, border: '6px solid #0f172a', marginTop: index * 40 },
          }),
        )}
      </div>
    </div>,
    size,
  );
}
