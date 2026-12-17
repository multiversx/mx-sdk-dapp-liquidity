import { render, screen } from '@testing-library/react';
import { MxLink } from '../MxLink';

describe('MxLink', () => {
  it('renders an https `to` as href, with rel hardening for external targets', () => {
    render(
      <MxLink to="https://explorer.example.com/address/0xabc" target="_blank">
        link
      </MxLink>
    );

    const anchor = screen.getByText('link').closest('a');

    expect(anchor?.getAttribute('href')).toBe(
      'https://explorer.example.com/address/0xabc'
    );
    expect(anchor?.getAttribute('rel')).toBe('noopener noreferrer nofollow');
    expect(anchor?.hasAttribute('to')).toBe(false);
  });

  it.each(['javascript:alert(document.cookie)', 'undefined/address/0xabc', ''])(
    'renders no href for unsafe or invalid `to` %p',
    (to) => {
      render(<MxLink to={to}>link</MxLink>);

      expect(screen.getByText('link').closest('a')?.hasAttribute('href')).toBe(
        false
      );
    }
  );
});
