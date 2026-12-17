import { isAddress } from 'viem';
import { ChainType } from '../../../../types/chainType';
import { TransactionNotSignedError } from '../../../../types/errors';
import { TokenType } from '../../../../types/token';
import { ServerTransaction } from '../../../../types/transaction';
import { safeWindow } from '../../../constants';
import { sameBridgeApiChainId } from '../../../helpers/resolveBridgeApiChainId';
import { getCompletePathname } from '../../../utils/getCompletePathname';
import { InitialTokensType } from '../../../utils/getInitialTokens';

export const updateUrlParams = ({
  firstTokenId,
  secondTokenId,
  callbackRoute,
  isTokensLoading,
  onNavigate
}: InitialTokensType & {
  callbackRoute: string;
  isTokensLoading: boolean;
  onNavigate?: (url: string, options?: object) => void;
}) => {
  if (isTokensLoading) {
    return;
  }

  const currentUrl = getCompletePathname();
  const searchParams = new URLSearchParams(safeWindow.location.search);

  if (firstTokenId) {
    searchParams.set('firstToken', firstTokenId);
  }

  if (secondTokenId) {
    searchParams.set('secondToken', secondTokenId);
  }

  const newUrl = `${callbackRoute}?${searchParams.toString()}`;

  if (currentUrl === newUrl) {
    return;
  }
  // Update the URL without triggering a navigation/reload. onNavigate is still
  // called so router-aware hosts (e.g. Next.js) can stay in sync, but the URL
  // is already updated client-side, so hard-navigating hosts won't cause a loop.
  safeWindow.history?.replaceState?.(null, '', newUrl);
  onNavigate?.(newUrl, { replace: true });
};

/**
 * Builds the wagmi `sendTransaction` parameters for a server-built EVM transaction.
 *
 * Only the fields the bridge needs are forwarded (no nonce, fee or type overrides from the
 * API), and `chainId` is pinned to the source chain the user selected: wagmi then refuses
 * to send if the wallet is on another network, rather than broadcasting the deposit there.
 */
export function buildEvmSendParams(
  transaction: ServerTransaction,
  {
    account,
    chainId
  }: { account: `0x${string}`; chainId: string | number | undefined }
) {
  const numericChainId = Number(chainId);

  if (!Number.isSafeInteger(numericChainId) || numericChainId <= 0) {
    throw new TransactionNotSignedError(
      'Missing or invalid source chain for the EVM transaction'
    );
  }

  if (!transaction.to || !isAddress(transaction.to, { strict: false })) {
    throw new TransactionNotSignedError(
      'Invalid recipient address returned for the EVM transaction'
    );
  }

  return {
    to: transaction.to,
    data: transaction.data,
    value: BigInt(transaction.value),
    gas: BigInt(transaction.gasLimit),
    account,
    chainId: numericChainId
  };
}

/** Prefer server transaction shape so signing matches the API even if chain metadata is stale. */
export function resolveSigningChainType(
  transaction: ServerTransaction,
  fallbackChain?: { chainType?: ChainType }
): ChainType | undefined {
  if (
    transaction.suiParams?.transactionBytes &&
    transaction.suiParams?.sender
  ) {
    return ChainType.sui;
  }
  if (transaction.instructions && transaction.feePayer) {
    return ChainType.sol;
  }
  if (transaction.bitcoinParams) {
    return ChainType.btc;
  }
  if (transaction.to && transaction.data !== undefined) {
    return ChainType.evm;
  }
  return fallbackChain?.chainType;
}

/**
 * Gets available tokens based on the source token and forced destination
 */
export const getAvailableTokens = (
  option: TokenType,
  targetTokens?: TokenType[],
  forcedDestinationTokenSymbol?: string
): TokenType[] => {
  if (forcedDestinationTokenSymbol) {
    const forcedToken = targetTokens?.find(
      (token) =>
        token.symbol.toLowerCase() ===
        forcedDestinationTokenSymbol.toLowerCase()
    );

    if (forcedToken) {
      return [forcedToken];
    }
    return [];
  }

  if (!option?.availableTokens) {
    return [];
  }

  const foundTokens: TokenType[] = [];

  for (const availableToken of option.availableTokens) {
    // The same contract address can exist on several EVM chains (e.g. PELL on
    // Ethereum and BSC), so the chain must match as well as the address.
    const foundToken = targetTokens?.find(
      (token) =>
        token.address.toLowerCase() === availableToken.address.toLowerCase() &&
        sameBridgeApiChainId(token.chainId, availableToken.chainId)
    );

    if (foundToken) {
      foundTokens.push(foundToken);
    }
  }

  return foundTokens;
};

/**
 * Finds the best paired destination token for a given source token.
 * Priority: availableTokens address match > symbol match (last resort).
 */
export const findPairedToken = (
  sourceToken: TokenType,
  targetTokens?: TokenType[],
  forcedDestinationTokenSymbol?: string
): TokenType | undefined => {
  const available = getAvailableTokens(
    sourceToken,
    targetTokens,
    forcedDestinationTokenSymbol
  );

  if (available.length > 0) {
    // available[] is already filtered by availableTokens address match; use order
    return available[0];
  }

  // Symbol fallback when availableTokens lookup yields nothing
  const symbolToMatch = forcedDestinationTokenSymbol ?? sourceToken.symbol;
  return targetTokens?.find(
    (t) => t.symbol.toLowerCase() === symbolToMatch.toLowerCase()
  );
};

/**
 * Gets the default receiving token (prefers USDC)
 */
export const getDefaultReceivingToken = (
  values: TokenType[],
  fallbackTokens?: TokenType[]
): TokenType | undefined => {
  return (
    values.find((x) => x.symbol.toLowerCase().includes('usdc')) ??
    fallbackTokens?.find((x) => x.symbol.toLowerCase().includes('usdc'))
  );
};

/** True when `tokenId` matches a token in the MVX list (compared by address). */
export const isTokenIdFromMvx = (
  tokenId: string | undefined,
  mvxTokens: TokenType[] | undefined
): boolean => {
  if (!tokenId) {
    return false;
  }
  return Boolean(
    mvxTokens?.some(
      (token) => token.address.toLowerCase() === tokenId.toLowerCase()
    )
  );
};
