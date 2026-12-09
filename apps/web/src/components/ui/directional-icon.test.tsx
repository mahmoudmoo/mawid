import { ArrowRight } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '@/test/render';

import { DirectionalIcon } from './directional-icon';

describe('DirectionalIcon', () => {
  it('is hidden from assistive technology', () => {
    const { container } = renderWithIntl(<DirectionalIcon icon={ArrowRight} />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('does not flip under dir="ltr" (en)', () => {
    const { container } = renderWithIntl(<DirectionalIcon icon={ArrowRight} />, 'en');
    expect(container.querySelector('svg')).not.toHaveClass('-scale-x-100');
  });

  it('flips under dir="rtl" (ar)', () => {
    const { container } = renderWithIntl(<DirectionalIcon icon={ArrowRight} />, 'ar');
    expect(container.querySelector('svg')).toHaveClass('-scale-x-100');
  });
});
