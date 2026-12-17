import { TransactionNotSignedError } from '../../../../../types/errors';
import { ServerTransaction } from '../../../../../types/transaction';
import { buildEvmSendParams } from '../bridgeFormHelpers';

// The constants barrel pulls in SVG assets that jest cannot parse.
jest.mock('../../../../constants', () => ({ safeWindow: {} }));

const ACCOUNT = '0x1111111111111111111111111111111111111111' as const;
const BRIDGE = '0xC65d8d96cddDB31328186EFA113a460b0Af9Ec63' as const;

const makeTx = (overrides: Record<string, unknown> = {}) =>
  ({
    to: BRIDGE,
    data: '0xdeadbeef',
    value: '1000',
    gasLimit: '21000',
    account: ACCOUNT,
    fromChainId: '56',
    ...overrides
  }) as unknown as ServerTransaction;

describe('buildEvmSendParams', () => {
  it('returns only the allowed fields, with bigint value/gas and a numeric chainId', () => {
    const params = buildEvmSendParams(
      makeTx({ nonce: 7, gasPrice: '999999', type: 'legacy', txHash: 'x' }),
      { account: ACCOUNT, chainId: '56' }
    );

    expect(params).toEqual({
      to: BRIDGE,
      data: '0xdeadbeef',
      value: BigInt(1000),
      gas: BigInt(21000),
      account: ACCOUNT,
      chainId: 56
    });
  });

  it.each([undefined, '', 'sui:mainnet', '0', '-1', '1.5'])(
    'throws when the source chainId is %p',
    (chainId) => {
      expect(() =>
        buildEvmSendParams(makeTx(), { account: ACCOUNT, chainId })
      ).toThrow(TransactionNotSignedError);
    }
  );

  it.each([undefined, '', '0x123', 'not-an-address'])(
    'throws when the recipient is %p',
    (to) => {
      expect(() =>
        buildEvmSendParams(makeTx({ to }), { account: ACCOUNT, chainId: 1 })
      ).toThrow(TransactionNotSignedError);
    }
  );

  it('accepts a lowercase (non-checksummed) recipient', () => {
    const lower = BRIDGE.toLowerCase();

    expect(
      buildEvmSendParams(makeTx({ to: lower }), {
        account: ACCOUNT,
        chainId: 1
      }).to
    ).toBe(lower);
  });
});
