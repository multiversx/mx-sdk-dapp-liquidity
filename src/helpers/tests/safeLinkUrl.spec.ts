import { safeLinkUrl } from '../safeLinkUrl';

describe('safeLinkUrl', () => {
  it('passes through https:// and http:// URLs unchanged', () => {
    expect(safeLinkUrl('https://etherscan.io/address/0xabc')).toBe(
      'https://etherscan.io/address/0xabc'
    );
    expect(safeLinkUrl('http://localhost:3000/status/0x1')).toBe(
      'http://localhost:3000/status/0x1'
    );
  });

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'blob:https://example.com/uuid'
  ])('rejects non-http(s) URL %p', (url) => {
    expect(safeLinkUrl(url)).toBeUndefined();
  });

  it('rejects relative, malformed and empty values', () => {
    expect(safeLinkUrl('/address/0xabc')).toBeUndefined();
    expect(safeLinkUrl('undefined/address/0xabc')).toBeUndefined();
    expect(safeLinkUrl('not a url')).toBeUndefined();
    expect(safeLinkUrl('')).toBeUndefined();
    expect(safeLinkUrl(undefined)).toBeUndefined();
  });

  it('rejects URLs longer than 2048 characters', () => {
    expect(
      safeLinkUrl(`https://example.com/${'a'.repeat(2048)}`)
    ).toBeUndefined();
  });
});
